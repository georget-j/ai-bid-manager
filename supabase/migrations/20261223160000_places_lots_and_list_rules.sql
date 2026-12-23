-- Find roofing work inside bigger contracts, read notices again after a parser
-- change, and show what a supplier list asks for. Additive, safe to run twice.

-- ── Lot names ─────────────────────────────────────────────────────────────────

-- "Repairs framework" can have a lot called "Roofing". The names are kept as text
-- so a list can search them without reading the lots themselves.
alter table opportunities add column if not exists lot_titles text;

create or replace function set_opportunity_lot_titles()
returns trigger
language plpgsql
as $$
begin
  new.lot_titles := case when jsonb_typeof(new.lots) = 'array' then (
    select string_agg(lot ->> 'title', ' | ')
      from jsonb_array_elements(new.lots) as lot
     where lot ->> 'title' <> ''
  ) end;
  return new;
end;
$$;

drop trigger if exists trg_set_opportunity_lot_titles on opportunities;
create trigger trg_set_opportunity_lot_titles
  before insert or update of lots on opportunities
  for each row execute function set_opportunity_lot_titles();

-- Only tenders that can still be open. Setting lots to itself runs the trigger.
update opportunities
   set lots = lots
 where lot_titles is null
   and replaced_by is null
   and status in ('active', 'planned')
   and (deadline_at is null or deadline_at > now())
   and jsonb_typeof(lots) = 'array'
   and lots <> '[]'::jsonb;

create index if not exists opportunities_lot_titles_trgm
  on opportunities using gin (lot_titles gin_trgm_ops);

-- ── Parser version ────────────────────────────────────────────────────────────

-- When a connector's version is newer than this, the next sync reads its last 90
-- days again (lib/procurement/sync.ts).
alter table sources
  add column if not exists parser_version text not null default '1';

-- ── What a supplier list asks for ─────────────────────────────────────────────

alter table manual_sources
  add column if not exists needs text,
  add column if not exists fee   text;

-- From notices 014567-2026 and 073331-2025 on Find a Tender, read 23 December 2026.
update manual_sources
   set needs = 'ISO 9001 and ISO 14001 or an equivalent, plus employers'', public, professional and product insurance.',
       fee   = '2.5% of the work you win through it, included in your prices. This is from its November 2025 notice, so check it when you apply.',
       checked_on = '2026-12-23'
 where name = 'Roofing & Associated Works Dynamic Market'
   and needs is null;
