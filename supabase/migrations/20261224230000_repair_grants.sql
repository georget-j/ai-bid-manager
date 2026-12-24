-- Buildings that have just been given money for work on their roof, for "Given
-- repair money" on the Buyers tab. Two new tables, nothing existing changes.
-- Safe to run twice. How it works: docs/SOURCE_CATALOG.md.

create table if not exists repair_grants (
  -- The list's name and the funder's own reference, or what stands in for one.
  id         text primary key,
  list_name  text not null,
  building   text not null check (building in ('church', 'school', 'other')),
  -- Who was given the money.
  recipient  text not null,
  project    text not null,
  -- What the applicant said about the roof.
  roof_work  text,
  council    text,
  -- As offered on the profile (UK_REGIONS). Empty when we can't tell.
  region     text,
  amount     numeric,
  awarded_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists repair_grants_awarded_idx
  on repair_grants (awarded_on desc);

-- When each funder's list was last looked at.
create table if not exists repair_grant_lists (
  name       text primary key,
  -- The files we last read, so the same ones aren't read again.
  read_key   text,
  checked_at timestamptz,
  tried_at   timestamptz,
  failures   integer not null default 0,
  last_error text
);

-- Service role only: no policies on purpose.
alter table repair_grants enable row level security;
alter table repair_grant_lists enable row level security;
