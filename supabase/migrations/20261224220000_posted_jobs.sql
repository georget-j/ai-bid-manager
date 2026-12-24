-- Jobs customers post themselves, and the prices roofers send them. Additive, safe
-- to run twice. The rules are in lib/posted-jobs.ts.
--
-- A job starts here as "checking". Once an operator approves it, a public row with
-- the same id goes in opportunities, without the customer's name, address or contact
-- details. Those stay here until the customer shares them with one firm.

create table if not exists posted_jobs (
  id             uuid primary key default gen_random_uuid(),
  -- SHA-256 of the secret in the customer's link. The secret itself isn't kept.
  key_hash       text not null unique,
  status         text not null default 'checking'
                 check (status in ('checking', 'live', 'refused', 'chosen', 'closed')),
  -- What the customer typed, as PostedJobSchema.
  job            jsonb not null,
  prices_by      timestamptz not null,
  -- [{id, kind, name}]. The files are in the posted-job-files bucket.
  files          jsonb not null default '[]',
  refused_reason text,
  checked_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists posted_jobs_status_idx on posted_jobs (status, created_at);

create table if not exists job_offers (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references posted_jobs(id) on delete cascade,
  org_id     uuid not null references orgs(id) on delete cascade,
  -- What the roofer typed, as OfferSchema.
  offer      jsonb not null,
  -- The firm's own details on the day it sent this.
  firm       jsonb not null,
  -- When the customer gave this firm their contact details.
  shared_at  timestamptz,
  chosen_at  timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, org_id)
);

create index if not exists job_offers_org_idx on job_offers (org_id);

-- Only the server reads or writes these, so there are no rules for signed-in users.
alter table posted_jobs enable row level security;
alter table job_offers enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('posted-job-files', 'posted-job-files', false, 4000000)
on conflict (id) do nothing;
