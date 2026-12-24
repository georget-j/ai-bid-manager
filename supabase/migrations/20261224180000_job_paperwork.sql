-- The quote and the safety plan a firm writes for one job. Additive, safe to run
-- twice. What each holds is in lib/quote.ts and lib/safety-plan.ts.

create table if not exists job_paperwork (
  org_id         uuid not null references orgs(id) on delete cascade,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  quote          jsonb,
  safety_plan    jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (org_id, opportunity_id)
);

create index if not exists job_paperwork_opportunity_idx
  on job_paperwork (opportunity_id);

alter table job_paperwork enable row level security;

drop policy if exists "job_paperwork_own" on job_paperwork;
create policy "job_paperwork_own"
  on job_paperwork for all
  to authenticated
  using (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  )
  with check (
    org_id in (select org_id from org_memberships where user_id = auth.uid())
  );
