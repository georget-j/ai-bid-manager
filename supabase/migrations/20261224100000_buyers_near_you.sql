-- For "Who buys near you": keep who won each contract and how it was bought, and
-- show each Scottish notice once. Nothing is deleted. Safe to run twice.

-- ── Awards ────────────────────────────────────────────────────────────────────

alter table opportunities
  add column if not exists winners    text[],
  -- 'advertised', 'invited', 'list' or 'direct'. Null when the buyer didn't say.
  add column if not exists how_bought text;

-- ── Reading old notices again, behind the new ones ────────────────────────────

-- Set while a source's last 90 days are being read again after a parser change.
-- The routine sync carries on in the meantime (lib/procurement/sync.ts).
alter table sources
  add column if not exists reread_from   timestamptz,
  add column if not exists reread_to     timestamptz,
  add column if not exists reread_cursor text;

-- ── One row for each Scottish notice ──────────────────────────────────────────

-- Public Contracts Scotland numbers notices by their place in the day's list:
-- "rls-2-JUL559826" one day is "rls-11-JUL559826" the next. Each number was stored
-- as another notice. The last part is the notice's own reference. The first copy
-- stored keeps it, and the rest point at that copy. They also lose their ocid, so
-- link_notice_versions doesn't pick one of them as the newest.
-- About 41,000 rows, each with many indexes.
set statement_timeout = '15min';

drop table if exists pg_temp.notice_copies;
create temporary table notice_copies as
select id,
       regexp_replace(source_notice_id, '^rls-[0-9]+-', '') as reference,
       first_value(id) over (
         partition by source_name, regexp_replace(source_notice_id, '^rls-[0-9]+-', '')
         order by (source_notice_id !~ '^rls-[0-9]+-') desc, created_at, id
       ) as keeper
  from opportunities
 where source_name in ('public-contracts-scotland', 'sell2wales');

-- Tenders that point at a copy of their award.
update opportunities o
   set replaced_by = c.keeper
  from notice_copies c
 where o.replaced_by = c.id
   and c.id <> c.keeper
   and o.id <> c.keeper;

update opportunities o
   set replaced_by = c.keeper,
       replaced_reason = 'updated',
       canonical_ocid = null
  from notice_copies c
 where o.id = c.id
   and c.id <> c.keeper
   and (o.replaced_by is distinct from c.keeper or o.canonical_ocid is not null);

update opportunities o
   set source_notice_id = c.reference
  from notice_copies c
 where o.id = c.keeper
   and c.id = c.keeper
   and o.source_notice_id <> c.reference;

-- A first copy can have been replaced by a later one, which now points back at it.
update opportunities o
   set replaced_by = null, replaced_reason = null
  from notice_copies c
 where o.id = c.keeper
   and c.id = c.keeper
   and exists (
     select 1 from notice_copies other
      where other.keeper = c.keeper and other.id = o.replaced_by
   );

drop table notice_copies;
reset statement_timeout;

-- ── Buyers page ───────────────────────────────────────────────────────────────

-- As in 047, without the repeats.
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
  group by o.buyer_name
  order by count(*) desc
  limit p_limit;
$$;
