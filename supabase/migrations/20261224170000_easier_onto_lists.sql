-- Helps firms onto supplier lists: notices when a closed one asks for firms again,
-- and entry rules for more lists. Additive, safe to run twice.
-- How it works: docs/SOURCE_CATALOG.md. What we read: docs/SUPPLIER_PACK.md.

alter table manual_sources
  -- "words in the title|words in the buyer's name", in lower case. A framework or
  -- approved list that matches is a new round of this closed one.
  add column if not exists reopen_watch    text[] not null default '{}',
  -- The latest round of a list that was closed, from the official notice.
  add column if not exists reopened_on     date,
  add column if not exists round_closes_on date,
  add column if not exists round_url       text;

update manual_sources m set reopen_watch = w.watch
from (values
  ('Devon and Somerset approved contractors',
   array['approved contractors|devon county council']),
  ('Bexley Council approved lists', array['approved|bexley']),
  ('CHIC Roofing Framework', array['roof|communities housing investment']),
  ('Barcud Roofing and Solar Framework', array['roof|barcud']),
  ('LHC Roofing Systems Framework', array['roof|lhc procurement']),
  ('Efficiency North roofing framework',
   array['roof|efficiency north', 'roof|en procure'])
) as w (name, watch)
where m.name = w.name and m.reopen_watch = '{}';

-- ── Entry rules we have now read ──────────────────────────────────────────────

update manual_sources set
  asks = '{trade-body}',
  needs = 'Your trade body can also be one that does the same job as those two. We only found its first notice, from 2024, and its title says it runs until 2028. Check that it still takes new firms before you spend time on it.',
  checked_on = '2026-12-24'
where name = 'Westmorland and Furness Council minor works'
  and checked_on < '2026-12-24';

update manual_sources set
  asks = '{public-liability:5000000,employers-liability:5000000}',
  needs = 'It also has a minimum turnover, and may ask for two years of accounts.',
  checked_on = '2026-12-24'
where name = 'Orkney Council construction works' and checked_on < '2026-12-24';

update manual_sources set
  asks = '{constructionline}',
  needs = 'Constructionline checks the firms for this list, and its free Associate account is enough to register. We only found the first notice, from 2021, so check that it still takes new firms.',
  checked_on = '2026-12-24'
where name = 'Ministry of Justice minor works' and checked_on < '2026-12-24';

update manual_sources set
  asks = '{ssip,public-liability:5000000,employers-liability:5000000}',
  what = 'Repairs, planned maintenance and minor works for the council. Roofing is category 1A for small repairs and 3C for planned work.',
  needs = 'Planned roofing (3C) needs £10 million of public liability insurance. Both need training in manual handling, working at height and asbestos awareness, ISO 9001 or a quality statement, and an environmental policy. It runs a credit check.',
  source_url = 'https://www.chelmsford.gov.uk/media/geaoirnl/dynamic-purchasing-system-contractors-guide.pdf',
  -- The weekly look now reads another page.
  page_hash = null,
  page_next_hash = null,
  checked_on = '2026-12-24'
where name = 'Chelmsford building maintenance and works'
  and checked_on < '2026-12-24';

update manual_sources set
  asks = '{past-jobs}',
  needs = 'The past job must be written up and backed by the client. For roofing it asks for no certificate, though it likes you to belong to a roofing trade body.',
  source_url = 'https://lse.lhcprocure.org.uk/dps/repairs-and-maintenance',
  page_hash = null,
  page_next_hash = null,
  checked_on = '2026-12-24'
where name = 'LHC Repairs and Maintenance' and checked_on < '2026-12-24';

update manual_sources set
  asks = '{past-jobs}',
  needs = 'You show that you can do the work. It asks for no minimum turnover, and you only send certificates and insurance once you are accepted. We only found papers from 2019, so check that it still takes new firms.',
  fee = 'A small percentage of the work you win. It tells you the rate with each job.',
  checked_on = '2026-12-24'
where name = 'Westworks Building Maintenance' and checked_on < '2026-12-24';

-- ── What we can only say in words ─────────────────────────────────────────────

update manual_sources set
  needs = 'To bid for a job, your turnover must be at least what that contract pays in a year. We only found its first notice, from 2020, so check that it still takes new firms before you spend time on it.',
  checked_on = '2026-12-24'
where name = 'Midland Heart repairs and maintenance' and checked_on < '2026-12-24';

update manual_sources set
  needs = 'Proof that you have the skills for the work. TrustMark, a safety certificate, ISO 9001 and ISO 14001 all help, but its notice doesn’t say you must have them.',
  checked_on = '2026-12-24'
where name = 'Plymouth Council energy efficiency works'
  and checked_on < '2026-12-24';

update manual_sources set
  needs = 'References, and the standard questionnaire for building firms about your finances and experience.',
  checked_on = '2026-12-24'
where name = 'NHS Works and Maintenance' and checked_on < '2026-12-24';

update manual_sources set
  area = 'South West and South East',
  places = 'UKJ, UKK',
  source_url = 'https://www.contractsfinder.service.gov.uk/Notice/a4d933f9-8034-4b6a-8d5f-4b479f892169',
  page_hash = null,
  page_next_hash = null,
  needs = 'A copy of its full notice says £10 million of public liability insurance. The original we read doesn’t give the rules, so check that first.',
  checked_on = '2026-12-24'
where name = 'Advantage South West roof repair and replacement'
  and checked_on < '2026-12-24';

update manual_sources set
  opens_next = 'Closed on 14 August 2026. Its papers say it will open again at least once in its first three years, and it can run to 2034. No date is given.',
  checked_on = '2026-12-24'
where name = 'Barcud Roofing and Solar Framework' and checked_on < '2026-12-24';

update manual_sources set
  needs = 'The firms on it now needed ISO 9001, ISO 14001 and ISO 45001, or had to answer extra questions instead. The next one may ask for the same.',
  checked_on = '2026-12-24'
where name = 'LHC Roofing Systems Framework' and checked_on < '2026-12-24';

-- ── One more list ─────────────────────────────────────────────────────────────

insert into manual_sources
  (position, name, kind, url, area, places, what, how, asks, needs, source_url, checked_on)
values
  (115, 'Shropshire Council approved contractors', 'supplier-list',
   'https://shropshire.gov.uk/doing-business-with-us/approved-contractor-list',
   'Shropshire', 'UKG22',
   'Building work for the council, some of it in value bands up to £50,000. Roofing is category 6.',
   'Fill in the roofing form on its page and email it to the council. You can apply at any time.',
   '{ssip}',
   'Everyone you send to a site needs an enhanced DBS check. The council also checks that your insurance is enough, but gives no amount.',
   'https://next.shropshire.gov.uk/media/omgkushi/conditions-operations-guide-v7-may-24.pdf',
   '2026-12-24')
on conflict do nothing;
