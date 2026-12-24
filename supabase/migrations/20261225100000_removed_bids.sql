-- Taking a tender off My bids deleted its stage, ticked past jobs and notes. They
-- are kept here instead, and go back if the firm adds the tender again. Additive,
-- safe to run twice.

create table if not exists removed_bids (
  org_id         uuid not null references orgs(id) on delete cascade,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  -- The bid_pipeline row as it was.
  bid            jsonb not null,
  removed_at     timestamptz not null default now(),
  primary key (org_id, opportunity_id)
);

create index if not exists removed_bids_opportunity_idx
  on removed_bids (opportunity_id);

-- Only the service role reads it, so there is no policy.
alter table removed_bids enable row level security;
