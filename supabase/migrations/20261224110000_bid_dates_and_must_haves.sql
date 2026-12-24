-- For "Warn early and track dates": the dates a firm has to keep on each bid, such
-- as a site visit or the last day for questions, and what the firm must already
-- have to be considered. Additive, safe to run twice.

-- ── Dates ────────────────────────────────────────────────────────────────────
-- The deadline for the bid itself stays in opportunities.deadline_at.

create table if not exists bid_dates (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references orgs(id) on delete cascade,
  opportunity_id  uuid not null references opportunities(id) on delete cascade,
  kind            text not null default 'other'
    check (kind in ('site_visit', 'site_visit_booking', 'questions', 'other')),
  label           text not null,
  -- Empty when the buyer gives no date, such as "visits by arrangement".
  on_date         date,
  -- The last day, when it runs over several.
  end_date        date,
  -- UK time, as the buyer writes it.
  at_time         time,
  must_attend     boolean not null default false,
  done_at         timestamptz,
  source_text     text,
  source_document text,
  -- Set on a date read from the tender, so reading it again finds the same row.
  -- Empty on a date the firm added.
  tender_key      text,
  -- The firm changed it, so reading the tender again leaves it alone.
  edited          boolean not null default false,
  -- The firm took it off. Kept so that it doesn't come back.
  hidden          boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index if not exists bid_dates_tender_key_idx
  on bid_dates (org_id, opportunity_id, tender_key);

alter table bid_dates enable row level security;

drop policy if exists "bid_dates_own" on bid_dates;
create policy "bid_dates_own"
  on bid_dates for all
  to authenticated
  using (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  )
  with check (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  );

-- ── Must-haves ───────────────────────────────────────────────────────────────

alter table opportunity_questions
  -- What the firm must already have, as read from the tender. Null means it
  -- hasn't been read for them; an empty list means the item isn't one.
  add column if not exists must_haves jsonb,
  -- The firm's own yes or no where its details can't tell: {"<key>": "yes"}.
  add column if not exists must_answers jsonb;
