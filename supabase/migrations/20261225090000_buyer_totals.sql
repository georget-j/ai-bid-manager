-- The Buyers page adds up every notice by buyer. Reading the whole table for that took
-- longer than the 8 seconds a request is allowed, so the page never loaded. The index
-- holds just what the sum needs.
--
-- It also stops counting copies of a notice that another has replaced, and jobs a firm
-- added for itself, which are private to that firm.

create index if not exists opportunities_buyer_totals_idx
  on opportunities (buyer_name)
  include (buyer_region, status, procurement_stage, value_amount, created_at)
  where replaced_by is null and added_by_org_id is null;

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
set search_path = public
as $$
  select
    o.buyer_name,
    max(o.buyer_region),
    count(*),
    count(*) filter (where o.status = 'active'),
    count(*) filter (where o.procurement_stage = 'award'),
    coalesce(sum(o.value_amount) filter (where o.value_amount > 0), 0),
    count(*) filter (where o.value_amount > 0),
    coalesce(avg(o.value_amount) filter (where o.value_amount > 0), 0),
    max(o.created_at),
    min(o.created_at)
  from opportunities o
  where o.replaced_by is null
    and o.added_by_org_id is null
    and o.buyer_name is not null
    and btrim(o.buyer_name) <> ''
  group by o.buyer_name
  order by count(*) desc
  limit p_limit;
$$;

revoke execute on function buyer_aggregates(int) from public, anon, authenticated;
grant execute on function buyer_aggregates(int) to service_role;
