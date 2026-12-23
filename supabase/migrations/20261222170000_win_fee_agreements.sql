-- 072: no-win-no-fee agreements (additive, idempotent).
--
-- win_fee_agreements: one row per org per tender, with the terms a business
-- agreed to before exporting its response and the result it reported.
-- win_fee_payments: each payment a winner receives, and the fee owed on it.
--
-- These are financial records, so:
--   * the rate, wording, tender title and buyer are copied in at signing and
--     survive the tender being removed from the catalog;
--   * an org that has agreements can't be deleted from under them (restrict);
--   * members can read their org's rows but only the server (service role) can
--     write, because a fee must not be editable by the business that owes it.

create table if not exists win_fee_agreements (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references orgs(id) on delete restrict,
  opportunity_id    uuid references opportunities(id) on delete set null,
  opportunity_title text not null,
  buyer_name        text,
  notice_value      numeric,

  fee_rate_bps      integer not null check (fee_rate_bps between 0 and 10000),
  terms_version     text not null,
  terms_text        text not null,
  signatory_name    text not null,
  signatory_role    text not null,
  accepted_by       uuid not null,
  accepted_email    text not null,
  accepted_at       timestamptz not null default now(),

  outcome           text not null default 'pending'
                      check (outcome in ('pending', 'won', 'lost', 'withdrawn')),
  outcome_at        timestamptz,
  -- What the contract is worth, if known. The fee doesn't depend on it.
  award_value       numeric(14, 2) check (award_value > 0),

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  unique (org_id, opportunity_id),
  -- Lets each payment point at an agreement that is won, at its agreed rate.
  unique (id, org_id, fee_rate_bps, outcome),
  constraint win_fee_value_needs_win
    check (award_value is null or outcome = 'won')
);

-- One row per payment the business receives from the buyer. Each creates a fee.
create table if not exists win_fee_payments (
  id                uuid primary key default gen_random_uuid(),
  agreement_id      uuid not null,
  org_id            uuid not null,
  fee_rate_bps      integer not null,
  agreement_outcome text not null default 'won' check (agreement_outcome = 'won'),

  received_on       date not null,
  amount            numeric(14, 2) not null check (amount > 0),
  fee_amount        numeric(14, 2) not null
                      generated always as
                        (round(amount * fee_rate_bps / 10000, 2)) stored,
  fee_status        text not null default 'due'
                      check (fee_status in ('due', 'invoiced', 'paid')),

  created_by        uuid not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  -- The rate always matches what was agreed, only a won tender can have
  -- payments, and the result can't change while there are any.
  constraint win_fee_payments_agreement_fkey
    foreign key (agreement_id, org_id, fee_rate_bps, agreement_outcome)
    references win_fee_agreements (id, org_id, fee_rate_bps, outcome)
    on update restrict on delete restrict
);

create index if not exists win_fee_payments_agreement_idx
  on win_fee_payments (agreement_id, received_on desc);
create index if not exists win_fee_payments_status_idx
  on win_fee_payments (fee_status);

alter table win_fee_agreements enable row level security;

drop policy if exists "win_fee_agreements_read" on win_fee_agreements;
create policy "win_fee_agreements_read" on win_fee_agreements
  for select to authenticated
  using (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  );

alter table win_fee_payments enable row level security;

drop policy if exists "win_fee_payments_read" on win_fee_payments;
create policy "win_fee_payments_read" on win_fee_payments
  for select to authenticated
  using (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  );
