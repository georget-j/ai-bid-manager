-- What the AI made of each open job for each firm, kept so that a job is read once
-- for a firm and not on every visit. See lib/job-fit.ts. Additive, safe to run twice.

create table if not exists job_fits (
  org_id         uuid not null references orgs(id) on delete cascade,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  -- Changes when the job, the firm's details or our instructions do.
  key            text not null,
  fit            jsonb not null,
  judged_at      timestamptz not null default now(),
  primary key (org_id, opportunity_id)
);

create index if not exists job_fits_opportunity_idx
  on job_fits (opportunity_id);

-- Only the service role reads it, so there is no policy.
alter table job_fits enable row level security;
revoke all on job_fits from anon, authenticated;
