-- 072: no-win-no-fee agreements (additive, idempotent).
--
-- One row per org per tender: the terms a business agreed to before exporting
-- its response, the result it reported, and the fee owed on a win.
--
-- This is a financial record, so:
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
  award_value       numeric(14, 2) check (award_value > 0),
  fee_amount        numeric(14, 2)
                      generated always as
                        (round(award_value * fee_rate_bps / 10000, 2)) stored,
  payment_status    text not null default 'not-due'
                      check (payment_status in ('not-due', 'due', 'invoiced', 'paid')),

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  unique (org_id, opportunity_id),
  -- A win always has a value and a fee; nothing else ever does.
  constraint win_fee_value_matches_outcome
    check ((outcome = 'won') = (award_value is not null)),
  constraint win_fee_payment_matches_outcome
    check ((outcome = 'won') = (payment_status <> 'not-due'))
);

create index if not exists win_fee_agreements_payment_idx
  on win_fee_agreements (payment_status) where outcome = 'won';

alter table win_fee_agreements enable row level security;

drop policy if exists "win_fee_agreements_read" on win_fee_agreements;
create policy "win_fee_agreements_read" on win_fee_agreements
  for select to authenticated
  using (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  );
