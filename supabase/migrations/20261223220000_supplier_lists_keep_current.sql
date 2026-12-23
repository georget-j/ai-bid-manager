-- Lets the site keep supplier lists current by itself: add new ones it finds in
-- official notices, close ones the buyer ends, and notice when a buyer's page
-- changes. Also adds five more lists. Additive, safe to run twice.
-- How it works: docs/SOURCE_CATALOG.md.

alter table manual_sources
  -- What we know the list by in official notices: its ocid, and "title|buyer".
  add column if not exists notice_keys         text[] not null default '{}',
  -- True when nobody has read it: everything on it comes from one notice.
  add column if not exists found_automatically boolean not null default false,
  -- The weekly look at the buyer's page (lib/catalog/list-pages.ts).
  add column if not exists page_hash           text,
  add column if not exists page_next_hash      text,
  add column if not exists page_checked_at     timestamptz,
  add column if not exists page_read_on        date,
  -- When something changed that we couldn't read for ourselves. It matters until
  -- someone reads the list again and sets a later checked_on.
  add column if not exists page_changed_on     date;

-- ── The notices behind lists we already have ──────────────────────────────────

update manual_sources m set notice_keys = k.keys
from (values
  ('Roofing & Associated Works Dynamic Market',
   array['ocds-h6vhtk-06569f',
         'roofing and associated work dynamic market|procurement for housing']),
  ('Capital Works list (Procurement for Housing)',
   array['ocds-h6vhtk-077476',
         'capital works and associated services dynamic purchasing system|procurement for housing limited']),
  ('Capital Works list for Scotland (Procurement for Housing)',
   array['ocds-h6vhtk-077ed0',
         'capital works and associated works dynamic purchasing system scotland|procurement for housing ltd t a pfh scotland']),
  ('Re-Roofing Installations (Procurement Assist)',
   array['ocds-h6vhtk-04cfd6',
         're roofing installations|procurement assist limited c o integrated facilities management bolton ltd ifm bolton']),
  ('ProcurePublic Dynamic Market for Works',
   array['ocds-h6vhtk-07bc13',
         'dynamic market for works and associated services|peabody trust']),
  ('South East Consortium Repairs and Maintenance',
   array['ocds-h6vhtk-0698aa',
         'repairs and maintenance dynamic market|sec procurement limited t a south east consortium',
         'ocds-h6vhtk-0698ab']),
  ('Estates Works and Capital Projects (Embark schools)',
   array['ocds-h6vhtk-0664b7',
         'estates works and capital projects dynamic market|embark multi academy trust']),
  ('NHS Works and Maintenance',
   array['ocds-h6vhtk-055985',
         'dps for works maintenance|london procurement partnership']),
  ('Home Group Repairs and Maintenance',
   array['ocds-h6vhtk-068dc9',
         'home group housing repairs and maintenance dynamic market|home group limited']),
  ('Kirklees Council repairs and maintenance',
   array['ocds-h6vhtk-051999',
         'dynamic purchasing system for construction contractors and subcontractors and ancillary services|the council of the borough of kirklees']),
  ('Powys Council minor construction works',
   array['ocds-h6vhtk-03965a',
         'dynamic purchasing system for the provision of minor construction works across the county of powys|powys county council']),
  ('Telford and Wrekin Council minor building works',
   array['ocds-h6vhtk-043473',
         'minor building works dps|telford and wrekin council',
         'ocds-h6vhtk-035ac8',
         'minor building works dps|telford wrekin council']),
  ('Devon and Somerset approved contractors',
   array['ocds-h6vhtk-06d459',
         'devon and somerset standing list of approved contractors sloac reopening 2026|devon county council']),
  ('CHIC Roofing Framework',
   array['ocds-h6vhtk-068355',
         'chic roofing framework|communities housing investment consortium ltd chic']),
  ('Barcud Roofing and Solar Framework',
   array['ocds-h6vhtk-069362',
         'bss26007 roofing and solar framework|barcud shared services']),
  ('CHIC All Under One Roof',
   array['ocds-h6vhtk-0659ab',
         'chic all under one roof dps|communities housing investment consortium ltd chic']),
  ('Places for People Property Works',
   array['ocds-h6vhtk-068f2f',
         'property works|places for people group limited']),
  ('LHC Repairs and Maintenance',
   array['ocds-h6vhtk-04e3bc',
         'repairs and maintenance dps|lhc procurement group',
         'ocds-h6vhtk-04e3c2',
         'repairs and maintenance dps|lhc procurement group for the welsh procurement alliance wpa',
         'ocds-h6vhtk-04e3ce',
         'repairs and maintenance dps|lhc procurement group for the scottish procurement alliance spa',
         'ocds-h6vhtk-059edf']),
  ('EN:Procure major and minor construction works',
   array['ocds-h6vhtk-04e3f2',
         'dps for major and minor construction works 2025|en procure ltd']),
  ('Ministry of Justice minor works',
   array['ocds-h6vhtk-02ad95',
         'moj minor works dynamic purchasing system|ministry of justice']),
  ('United Utilities building and trades',
   array['ocds-h6vhtk-077db5',
         'pro005124 works dynamic market building operations labour trade services|united utilities water limited']),
  ('Acivico building and repairs',
   array['ocds-h6vhtk-03692e',
         'dynamic purchasing system dps building maintenance and repair services|acivico design construction and facilities management limited']),
  ('Aspire Housing maintenance works',
   array['ocds-h6vhtk-042ad9',
         'dps maintenance works|aspire housing limited']),
  ('East Midlands Homes maintenance',
   array['ocds-h6vhtk-055324',
         'maintenance market v2|east midlands housing group']),
  ('Accent Housing works and repairs',
   array['ocds-h6vhtk-030710',
         'encompass dps|accent housing ltd']),
  ('Westmorland and Furness Council minor works',
   array['ocds-h6vhtk-045a04',
         'dps property maintenance minor works 2024 2028|westmorland and furness council']),
  ('Epping Forest repairs (Qualis)',
   array['ocds-h6vhtk-0557b7',
         'provision of repairs and maintenance|epping forest dc']),
  ('University of Greenwich minor works',
   array['ocds-h6vhtk-04e738',
         'greenwich minor works dynamic purchasing system|university of greenwich']),
  ('Arun Council property repairs',
   array['ocds-h6vhtk-03c33f',
         'dynamic purchasing system dps for the provision of property repairs maintenance and inspection services|arun district council']),
  ('Plymouth Community Homes building works',
   array['ocds-h6vhtk-05e54d',
         'general building landscaping works|plymouth community homes']),
  ('Bield Housing repairs and maintenance',
   array['ocds-h6vhtk-06c9ea',
         'dynamic purchasing system for repairs and maintenance 2026 31 36|bield housing care']),
  ('Orkney Council construction works',
   array['ocds-h6vhtk-059cbf',
         'dynamic purchasing construction civil engineering and associated works revised|orkney islands council']),
  ('Aberystwyth University and partners minor works',
   array['ocds-h6vhtk-03636f',
         'minor works dynamic purchasing system|aberystwyth university'])
) as k (name, keys)
where m.name = k.name and m.notice_keys = '{}';

-- ── More lists ────────────────────────────────────────────────────────────────

insert into manual_sources
  (position, name, kind, url, area, places, what, how, needs, fee, closes_on,
   source_url, checked_on, notice_keys)
values
  (61, 'Nottinghamshire councils minor works', 'supplier-list',
   'https://procontract.due-north.com/Advert/Index?advertId=95988728-e8ea-ef11-8134-005056b64545',
   'Mansfield, Ashfield, Rushcliffe and Broxtowe', 'UKF1',
   'Small building jobs and maintenance for four councils in Nottinghamshire. Roofing is one of its trades.',
   'Register on ProContract, which is free, then open the advert and apply.',
   null, null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/005279-2025', '2026-12-23',
   array['ocds-h6vhtk-04e26f', 'minor construction works and maintenance dynamic purchasing system dps|nottinghamshire county council']),

  (62, 'Orbit homes repair and replacement works', 'supplier-list',
   'https://procontract.due-north.com', 'Midlands, East Anglia, London and the South East',
   'UKF, UKG, UKH, UKI, UKJ',
   'One-off jobs for Orbit, a housing association. Flat and pitched roofing is lot 6, and rooflines are in lot 7.',
   'Register on ProContract, which is free, then search for DN724019.',
   null, null, '2029-02-23',
   'https://www.contractsfinder.service.gov.uk/Notice/f97cab1e-143c-4ccf-ae59-01e652ce86b9', '2026-12-23',
   array['ocds-h6vhtk-046922', 'construction asset upgrade reinvestment works dps|orbit group limited']),

  (63, 'Coventry University minor works', 'supplier-list',
   'https://www.delta-esourcing.com/respond/66799A42F8', 'Coventry', 'UKG33',
   'Maintenance and small building jobs for the university. Lot 4 includes roof repairs and roof replacements.',
   'Register on Delta eSourcing, which is free, and answer its questionnaire.',
   null, null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/076636-2025', '2026-12-23',
   array['ocds-h6vhtk-04073c', 'dynamic purchasing system minor works and maintenance|coventry university']),

  (64, 'Plymouth Council energy efficiency works', 'supplier-list',
   'https://www.incic.org.uk/about-plymouth-ee-dps/', 'Anywhere in the UK', 'UK',
   'Insulation and energy saving work on homes, open to other public bodies too. Lot 1 covers the building work that goes with it, including roofing.',
   'Follow “Join EEDPS Now” on its page.',
   'Its page points firms to TrustMark, so ask if you need it.', null, '2028-09-30',
   'https://www.find-tender.service.gov.uk/Notice/004833-2025', '2026-12-23',
   array['ocds-h6vhtk-04de5f', 'energy efficiency dynamic purchasing system eedps|plymouth city council']),

  (125, 'Fife Housing Group planned works', 'supplier-list',
   'https://www.publiccontractsscotland.gov.uk/Search/Search_Switch.aspx?ID=724662', 'Fife', 'UKM72',
   'Planned work and repairs on homes in Fife. Roofing has its own lot, for repairs and full replacements.',
   'Register on Public Contracts Scotland, then open the notice.',
   'We only found its first notice, from 2023, which gave it five years. Check that it still takes new firms first.',
   null, null,
   'https://www.find-tender.service.gov.uk/Notice/006329-2023', '2026-12-23',
   array['ocds-h6vhtk-03ae0e', 'capital works dynamic purchasing system|fife housing group'])
on conflict do nothing;

-- ── What still needs a person ─────────────────────────────────────────────────

-- As before, except that a list the site watches for itself is only due a check
-- by hand when something changed that it couldn't read.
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
      from manual_sources
      where page_changed_on > checked_on
         or (checked_on + check_every_days <= current_date
             and notice_keys = '{}'
             and (page_read_on is null or page_read_on <= current_date - 21))
    )
  );
$$;
