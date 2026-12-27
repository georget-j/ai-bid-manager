-- Adds the London Construction Programme's list to Supplier lists, and two small
-- indexes for the Buyers tab: announced jobs, and bigger contracts won lately.
-- Additive, safe to run twice.

insert into manual_sources
  (position, name, kind, url, area, places, what, how, asks, needs, fee, closes_on, is_open, opens_next, source_url, checked_on)
select
  145, 'London Construction Programme Minor Works', 'supplier-list',
  'https://londonconstructionprogramme.co.uk/join-us/become-supplier',
  'London', 'UKI',
  'Smaller building, repair and maintenance jobs for London councils and other public bodies. Roofing is one of its thirty categories. Southwark Council and London Fire Brigade have used it for roof jobs.',
  'Register on its page, then choose the roofing category. It takes new firms at any time.',
  '{}',
  'It checks your finances before letting you on. We couldn’t find its other rules, so ask its support team before you start.',
  null, null, true, null,
  'https://londonconstructionprogramme.co.uk/procurement/dpss-and-dpms/minor-works-services',
  '2026-12-27'
where not exists (
  select 1 from manual_sources
  where name = 'London Construction Programme Minor Works'
);

create index if not exists opportunities_announced_idx
  on opportunities (published_at)
  where procurement_stage = 'planning' and replaced_by is null;

create index if not exists opportunities_big_wins_idx
  on opportunities (published_at)
  where procurement_stage = 'award'
    and replaced_by is null
    and value_amount >= 250000;
