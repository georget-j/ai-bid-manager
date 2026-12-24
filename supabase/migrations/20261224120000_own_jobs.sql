-- Jobs a firm adds itself: private invitations, framework jobs and enquiries.
-- Additive and safe to run twice.
--
-- They sit in opportunities so the questions, answers, files and My bids work the
-- same as for a public tender. added_by_org_id says whose it is. Null means a
-- public notice, which every existing row is.

alter table opportunities
  add column if not exists added_by_org_id uuid references orgs(id) on delete cascade,
  -- Who asked, the framework it came through and the person to contact.
  add column if not exists own_job jsonb;

create index if not exists opportunities_added_by_org_idx
  on opportunities (added_by_org_id)
  where added_by_org_id is not null;

-- Signed-in users could read every row. Now only public notices and their own.
drop policy if exists "opportunities_read" on opportunities;
create policy "opportunities_read"
  on opportunities for select
  to authenticated
  using (
    added_by_org_id is null
    or added_by_org_id in (
      select om.org_id from org_memberships om where om.user_id = auth.uid()
    )
  );

-- ── Buyers page ───────────────────────────────────────────────────────────────

-- As in 20261224100000, without firms' own jobs.
create or replace function buyer_aggregates(p_limit int default 200)
returns table (
  buyer_name   text,
  buyer_region text,
  opp_count    bigint,
  open_count   bigint,
  award_count  bigint,
  total_value  numeric,
  value_count  bigint,
  avg_value    numeric,
  last_seen    timestamptz,
  first_seen   timestamptz
)
language sql
stable
as $$
  select
    o.buyer_name,
    (array_agg(o.buyer_region) filter (where o.buyer_region is not null))[1]
      as buyer_region,
    count(*)                                                   as opp_count,
    count(*) filter (where o.status = 'active')                as open_count,
    count(*) filter (where o.procurement_stage = 'award')      as award_count,
    coalesce(sum(o.value_amount) filter (where o.value_amount > 0), 0)
      as total_value,
    count(*) filter (where o.value_amount > 0)                 as value_count,
    coalesce(avg(o.value_amount) filter (where o.value_amount > 0), 0)
      as avg_value,
    max(o.created_at)                                          as last_seen,
    min(o.created_at)                                          as first_seen
  from opportunities o
  where o.buyer_name is not null and btrim(o.buyer_name) <> ''
    and o.replaced_by is null
    and o.added_by_org_id is null
  group by o.buyer_name
  order by count(*) desc
  limit p_limit;
$$;
