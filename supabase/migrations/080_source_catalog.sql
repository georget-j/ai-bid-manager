-- 080: one catalogue for every source (additive, idempotent).
--
-- 1. Each source has its own update schedule and a lease, so frequent cron calls
--    only do work that is due and two calls can't sync one source at once.
-- 2. Every run is recorded.
-- 3. Notices about the same tender are linked, so searches can show one row for it.
-- 4. Sites that can only be checked by hand are listed with the date to check next.
-- 5. A private bucket holds the compressed original notices, outside the database.
--
-- Run before deploying the code that uses it.

-- ── Schedule ──────────────────────────────────────────────────────────────────

alter table sources
  add column if not exists cadence_minutes      integer not null default 1200,
  add column if not exists next_due_at          timestamptz not null default now(),
  add column if not exists locked_until         timestamptz,
  -- End of the window a part-finished walk is reading. last_successful_sync_at
  -- only moves to it once the walk is complete, so an interruption loses nothing.
  add column if not exists window_to            timestamptz,
  add column if not exists consecutive_failures integer not null default 0;

update sources set cadence_minutes = 60
  where name in ('find-tender', 'contracts-finder') and cadence_minutes = 1200;
update sources set cadence_minutes = 360
  where name in ('public-contracts-scotland', 'sell2wales') and cadence_minutes = 1200;

-- Contracts Finder was asked for dates using names it doesn't recognise, so it
-- ignored them and the saved position is somewhere in its history. Start again
-- from 90 days ago, which covers the tenders that can still be open.
update sources
  set last_cursor = null,
      window_to = null,
      last_successful_sync_at = now() - interval '90 days'
  where name = 'contracts-finder' and last_cursor like '%postedFrom=%';

-- Hand out sources that are due, and hold each for the caller. A crashed run's
-- lease simply expires.
create or replace function claim_due_sources(p_names text[], p_lease_minutes int default 10)
returns setof sources
language sql
as $$
  update sources s
     set locked_until = now() + make_interval(mins => p_lease_minutes)
   where s.id in (
     select id from sources
      where enabled
        and name = any (p_names)
        and next_due_at <= now()
        and (locked_until is null or locked_until < now())
      order by next_due_at
      for update skip locked
   )
  returning s.*;
$$;

-- ── Run history ───────────────────────────────────────────────────────────────

create table if not exists source_runs (
  id           bigint generated always as identity primary key,
  source_name  text not null,
  started_at   timestamptz not null,
  finished_at  timestamptz not null default now(),
  window_from  timestamptz,
  window_to    timestamptz,
  pages        integer not null default 0,
  fetched      integer not null default 0,
  stored       integer not null default 0,
  duplicates   integer not null default 0,
  complete     boolean not null,
  errors       jsonb not null default '[]'
);
create index if not exists source_runs_source_idx
  on source_runs (source_name, started_at desc);
-- Service role only: no policies on purpose.
alter table source_runs enable row level security;

-- ── One row per tender ────────────────────────────────────────────────────────

-- A row with replaced_by set is an older or repeated notice. It stays, because
-- saved bids point at it, but lists of live tenders leave it out.
alter table opportunities
  add column if not exists replaced_by     uuid references opportunities(id) on delete set null,
  add column if not exists replaced_reason text;

create index if not exists opportunities_replaced_by_idx
  on opportunities (replaced_by) where replaced_by is not null;
create index if not exists opportunities_live_idx
  on opportunities (deadline_at)
  where replaced_by is null and status in ('active', 'planned');

-- Point each notice at the newest one for the same tender. Only notices published
-- before the award replace each other: one framework can have many separate
-- awards. An award takes over from the tender unless its deadline is still ahead,
-- as it can be when a tender has several lots.
create or replace function link_notice_versions(p_ocids text[])
returns integer
language plpgsql
as $$
declare
  changed integer;
begin
  with notices as (
    select id, source_name, canonical_ocid as ocid, deadline_at, replaced_by, replaced_reason,
           procurement_stage in ('award', 'contract', 'implementation') as awarded,
           row_number() over (
             partition by source_name, canonical_ocid,
                          procurement_stage in ('award', 'contract', 'implementation')
             order by published_at desc nulls last, source_notice_id desc
           ) as age
      from opportunities
     where canonical_ocid = any (p_ocids)
  ),
  wanted as (
    select n.id, n.replaced_by, n.replaced_reason,
           case when n.age > 1 then latest.id
                when n.deadline_at is null or n.deadline_at < now() then award.id
           end as target,
           case when n.age > 1 then 'updated' else 'awarded' end as reason
      from notices n
      join notices latest
        on latest.source_name = n.source_name and latest.ocid = n.ocid
       and not latest.awarded and latest.age = 1
      left join notices award
        on award.source_name = n.source_name and award.ocid = n.ocid
       and award.awarded and award.age = 1
     where not n.awarded
  )
  update opportunities o
     set replaced_by = w.target,
         replaced_reason = case when w.target is not null then w.reason end
    from wanted w
   where o.id = w.id
     and w.replaced_by is distinct from w.target
     -- A copy of another source's tender stays marked as one.
     and not (w.target is null and w.replaced_reason = 'duplicate');
  get diagnostics changed = row_count;
  return changed;
end;
$$;

-- Link everything already stored.
select link_notice_versions(array_agg(distinct canonical_ocid))
  from opportunities where canonical_ocid is not null;

-- ── Sources checked by hand ───────────────────────────────────────────────────

create table if not exists manual_sources (
  name             text primary key,
  kind             text not null check (kind in ('supplier-list', 'portal')),
  url              text not null unique check (url like 'https://%'),
  area             text not null,
  what             text not null,
  how              text not null,
  checked_on       date not null,
  check_every_days integer not null default 30,
  position         integer not null default 100
);
alter table manual_sources enable row level security;
drop policy if exists "manual_sources_read" on manual_sources;
create policy "manual_sources_read" on manual_sources
  for select to authenticated using (true);

insert into manual_sources (position, name, kind, url, area, what, how, checked_on) values
  (10, 'Roofing & Associated Works Dynamic Market', 'supplier-list', 'https://www.procurementforhousing.co.uk/framework/roofing-associated-works-dynamic-market/',
   'England, Wales and Northern Ireland', 'Roofing for housing associations, councils and other public bodies.',
   'Open to new firms until February 2036. Apply from the page.', '2026-12-22'),
  (20, 'Capital Works and Decarbonisation Dynamic Markets', 'supplier-list', 'https://www.inprova.com/dynamic-markets/',
   'See each market', 'Refurbishment, retrofit and low-carbon building work.',
   'Open to new firms at any time. Apply through a Panacea account.', '2026-12-22'),
  (30, 'Chelmsford building maintenance and works', 'supplier-list', 'https://www.chelmsford.gov.uk/business/procurement-and-supplying-the-council/dynamic-purchasing-system-for-building-maintenance-and-works/',
   'Chelmsford City Council', 'Reactive and planned maintenance, minor works and groundworks.',
   'Apply at any time through a free Delta eSourcing account.', '2026-12-22'),
  (40, 'Delta eSourcing', 'portal', 'https://www.delta-esourcing.com/',
   'UK', 'Used by councils, housing associations and other public bodies.',
   'Free supplier account needed.', '2026-12-22'),
  (50, 'myTenders', 'portal', 'https://www.mytenders.co.uk/',
   'UK', 'Contract notices published by public bodies.',
   'Free supplier account.', '2026-12-22'),
  (60, 'eTendersNI', 'portal', 'https://etendersni.gov.uk/epps/home.do',
   'Northern Ireland', 'Northern Ireland government departments and public bodies.',
   'Search without an account. Register to respond.', '2026-12-22'),
  (70, 'CompeteFor', 'portal', 'https://www.competefor.com/',
   'UK', 'Subcontract work on large projects, including new housing and refurbishment.',
   'Free supplier account.', '2026-12-22'),
  (80, 'HS2 supply chain', 'portal', 'https://www.hs2.org.uk/suppliers/indirect-contract-opportunities?dir=desc',
   'HS2 route', 'Subcontract packages from HS2''s main contractors, live and past.',
   'Browse without an account. Apply through CompeteFor.', '2026-12-22')
on conflict (name) do nothing;

-- ── Archive ───────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public)
values ('source-archive', 'source-archive', false)
on conflict (id) do nothing;

-- ── Health ────────────────────────────────────────────────────────────────────

create or replace function catalog_health()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'notices', (select count(*) from opportunities),
    'notice_bytes', pg_total_relation_size('opportunities'),
    'live_tenders', (
      select count(*) from opportunities
       where replaced_by is null and status in ('active', 'planned') and deadline_at > now()
    ),
    'sources', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', name,
        'display_name', display_name,
        'cadence_minutes', cadence_minutes,
        'complete_to', last_successful_sync_at,
        'last_run_at', last_run_at,
        'next_due_at', next_due_at,
        'catching_up', last_cursor is not null,
        'failures', consecutive_failures,
        'last_error', last_error
      ) order by display_name), '[]')
      from sources where enabled and name <> 'manual-upload'
    ),
    'manual_due', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'url', url, 'checked_on', checked_on)
        order by checked_on), '[]')
      from manual_sources where checked_on + check_every_days <= current_date
    )
  );
$$;

-- Database functions are callable by any signed-in user unless told otherwise.
revoke execute on function claim_due_sources(text[], int) from public, anon, authenticated;
revoke execute on function link_notice_versions(text[]) from public, anon, authenticated;
revoke execute on function catalog_health() from public, anon, authenticated;
grant execute on function claim_due_sources(text[], int) to service_role;
grant execute on function link_notice_versions(text[]) to service_role;
grant execute on function catalog_health() to service_role;
