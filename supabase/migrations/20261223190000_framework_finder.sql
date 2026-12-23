-- What the framework finder on Supplier lists needs to know about each list:
-- the rules it can check against a firm, where the work is, how long it is open,
-- and the page each fact came from. Additive, safe to run twice.
--
-- When you add or re-check a list, read its page, update these fields and set
-- checked_on. Leave asks empty if you couldn't read the rules, and fee null if you
-- found none stated: the page then says so. Sources: docs/SUPPLIER_PACK.md.

alter table manual_sources
  -- Rule codes from lib/supplier-pack/match.ts, such as iso9001.
  add column if not exists asks       text[] not null default '{}',
  -- Region codes, such as "UKG, UKL". "UK" is everywhere. Null is not known.
  add column if not exists places     text,
  add column if not exists closes_on  date,
  -- False when it isn't taking new firms.
  add column if not exists is_open    boolean not null default true,
  -- For a closed list: what is known about when it opens again.
  add column if not exists opens_next text,
  add column if not exists source_url text;

alter table manual_sources drop constraint if exists manual_sources_closed_says_when;
alter table manual_sources add constraint manual_sources_closed_says_when
  check (is_open or opens_next is not null);

-- ── Lists that were already here ──────────────────────────────────────────────

update manual_sources set
  what = 'Roofing on homes and public buildings, for housing associations, councils and other public bodies.',
  how = 'Choose “Register as a supplier” on its page.',
  asks = '{iso9001,iso14001,public-liability,employers-liability,professional-indemnity,past-jobs}',
  needs = 'Product liability insurance as well. For public buildings, its first notice also asked for trade association membership and approval to install your flat roofing systems.',
  fee = '2.5% of the work you win, included in your prices.',
  places = 'UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK, UKL, UKN',
  closes_on = '2036-02-01',
  source_url = 'https://www.find-tender.service.gov.uk/Notice/014567-2026',
  checked_on = '2026-12-23'
where name = 'Roofing & Associated Works Dynamic Market' and source_url is null;

update manual_sources set
  name = 'Capital Works list (Procurement for Housing)',
  area = 'England, Wales and Northern Ireland',
  what = 'Planned work on homes for housing associations and councils. Roofing is one of its twelve categories.',
  how = 'Register on Panacea, its tender site, then choose the roofing category.',
  places = 'UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK, UKL, UKN',
  closes_on = '2029-02-23',
  source_url = 'https://www.find-tender.service.gov.uk/Notice/088240-2026',
  checked_on = '2026-12-23',
  position = 60
where name = 'Capital Works and Decarbonisation Dynamic Markets' and source_url is null;

update manual_sources set
  area = 'Chelmsford, Essex',
  what = 'Repairs, planned maintenance and minor works for the council. Its page doesn’t mention roofing by name.',
  how = 'Register on Delta eSourcing, which is free, then use the access code for your trade.',
  places = 'UKH3',
  source_url = url,
  position = 140
where name = 'Chelmsford building maintenance and works' and source_url is null;

-- ── More lists ────────────────────────────────────────────────────────────────

insert into manual_sources
  (position, name, kind, url, area, places, what, how, asks, needs, fee, closes_on, is_open, opens_next, source_url, checked_on)
values
  (20, 'Re-Roofing Installations (Procurement Assist)', 'supplier-list',
   'https://www.delta-esourcing.com/respond/U8W374VQB8', 'Anywhere in the UK', 'UK',
   'Re-roofing, roof repairs, chimney removal and turning flat roofs into pitched ones, for any public body.',
   'Register on Delta eSourcing and answer its questionnaire.',
   '{}', null, null, '2029-05-31', true, null,
   'https://www.find-tender.service.gov.uk/Notice/001165-2025', '2026-12-23'),

  (30, 'ProcurePublic Dynamic Market for Works', 'supplier-list',
   'https://www.procurepublic.co.uk/tenders/', 'Anywhere in the UK', 'UK',
   'Set up by Peabody, a large housing association, for any public body. Roofing is category W3.',
   'Fill in the application form on its page and choose W3.',
   '{}', null, '2% of the work you win. Its notice says to check the rate in the application documents.', null, true, null,
   'https://www.find-tender.service.gov.uk/Notice/108172-2026', '2026-12-23'),

  (40, 'South East Consortium Repairs and Maintenance', 'supplier-list',
   'https://southeastconsortium.org.uk/suppliers', 'Anywhere in England',
   'UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK',
   'Repairs and planned work for housing associations and councils. Roofing comes under planned maintenance.',
   'Register on In-tend and answer its questionnaire. It says to expect an answer in 7 to 14 days.',
   '{}', 'It asks about your accreditations, insurance and size.',
   'Up to 2% of the work you win.', null, true, null,
   'https://www.theconstructionindex.co.uk/tenders/view/36321', '2026-12-23'),

  (50, 'Estates Works and Capital Projects (Embark schools)', 'supplier-list',
   'https://www.delta-esourcing.com/tenders/UK-title/642Y5CBBF9', 'Anywhere in the UK', 'UK',
   'Building work for a group of academy schools, and open to other public bodies. Roofing is one of its trades.',
   'Register on Delta eSourcing to see the documents and apply.',
   '{}', null, '2% of the work you win.', '2031-03-08', true, null,
   'https://www.find-tender.service.gov.uk/Notice/020641-2026', '2026-12-23'),

  (70, 'Capital Works list for Scotland (Procurement for Housing)', 'supplier-list',
   'https://app.panacea-software.com/pfh/', 'Scotland', 'UKM',
   'Planned work on homes for housing associations and councils. Roofing is one of its twelve categories.',
   'Register on Panacea, its tender site, then choose the roofing category.',
   '{}', null, null, '2029-02-23', true, null,
   'https://www.find-tender.service.gov.uk/Notice/092926-2026', '2026-12-23'),

  (80, 'NHS Works and Maintenance', 'supplier-list',
   'https://www.lpp.nhs.uk/categories/estates-facilities-corporate-services/works-and-maintenance-dynamic-purchasing-system/',
   'Anywhere in the UK', 'UK',
   'Repairs and building work for hospitals and other public bodies. Roofing is one of its categories.',
   'Register on Atamis, search for C49406 and answer the questionnaire.',
   '{}', 'It asks for references.',
   'Free to apply. We found nothing about a fee on work you win.', '2029-02-23', true, null,
   'https://www.find-tender.service.gov.uk/Notice/037597-2025', '2026-12-23'),

  (90, 'Home Group Repairs and Maintenance', 'supplier-list',
   'https://www.find-tender.service.gov.uk/Notice/039092-2026', 'Anywhere in England',
   'UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK',
   'Planned roofing and roof repairs for one large housing association.',
   'Download the conditions attached to the notice, then email Dynamic.Markets@homegroup.org.uk.',
   '{}', 'It runs a credit check and asks you to fill in a questionnaire.',
   null, '2029-04-30', true, null,
   'https://www.find-tender.service.gov.uk/Notice/039092-2026', '2026-12-23'),

  (100, 'Kirklees Council repairs and maintenance', 'supplier-list',
   'https://ypo2.my.site.com/s/Welcome', 'Kirklees, West Yorkshire', 'UKE44',
   'Work on council homes and buildings, with a category for flat and pitched roofs.',
   'Register on the YPO supplier site, which is free, and look under “Find Opportunities”.',
   '{}', null, null, '2029-02-23', true, null,
   'https://www.find-tender.service.gov.uk/Notice/104185-2026', '2026-12-23'),

  (110, 'Powys Council minor construction works', 'supplier-list',
   'https://etenderwales.bravosolution.co.uk', 'Powys, Wales', 'UKL24',
   'Building jobs for the council. Several school re-roofing jobs have gone through it.',
   'Register on eTenderWales, open “Open Access PQQs” and choose PQQ_33397.',
   '{ssip,constructionline-silver}',
   'Public and employers’ liability insurance, or your agreement to have both before a contract is awarded.',
   null, '2029-02-23', true, null,
   'https://www.find-tender.service.gov.uk/Notice/016132-2026', '2026-12-23'),

  (120, 'Aberdeenshire Council replacement works', 'supplier-list',
   'https://www.publictendersscotland.publiccontractsscotland.gov.uk/', 'Aberdeenshire, Scotland', 'UKM50',
   'Roof replacements on council homes and other council buildings.',
   'Register on PCS-Tender. Council homes are PQQ_6865 and other buildings are PQQ_6864.',
   '{}', null, null, '2030-05-07', true, null,
   'https://www.publiccontractsscotland.gov.uk/search/show/search_view.aspx?ID=APR553839', '2026-12-23'),

  (130, 'Telford and Wrekin Council minor building works', 'supplier-list',
   'https://in-tendhost.co.uk/telford', 'Telford, Shropshire', 'UKG21',
   'Building jobs from £50,000 to £800,000. It has no roofing category, but a roofing job has been let through it.',
   'Register on In-tend, then look for the Minor Building Works DPS under current tenders.',
   '{constructionline-gold,public-liability:5000000,employers-liability:5000000}',
   'These rules come from its November 2023 guide, so check them before you apply.',
   null, '2028-10-31', true, null,
   'http://www.bit-group.co.uk/media/1549/dps-how-to-join-with-criteria-minor-works-nov-2023.pdf', '2026-12-23'),

  (150, 'Southwark Council approved contractors', 'supplier-list',
   'https://www.southwark.gov.uk/business/council-procurement/get-approved-contractor-list',
   'Southwark, London', 'UKI44',
   'The council picks from firms that SafeContractor has checked. Its page doesn’t say which trades.',
   'Apply to SafeContractor from the council’s page.',
   '{safecontractor}', null, null, null, true, null,
   'https://www.southwark.gov.uk/business/council-procurement/get-approved-contractor-list', '2026-12-22'),

  -- Not taking new firms at the moment.
  (210, 'Devon and Somerset approved contractors', 'supplier-list',
   'https://www.supplyingthesouthwest.org.uk', 'Devon and Somerset', 'UKK23, UKK4',
   'Building work, mostly £5,000 to £250,000, for councils and schools. Flat and pitched roofing have their own categories.',
   'Register on Supplying the South West to hear when it opens.',
   '{}', 'You need an accreditation from the council’s checking company before you can be picked for a job.',
   null, null, false, 'Expected to open about once a year. The 2026 round has closed and we found no date for the next.',
   'https://www.find-tender.service.gov.uk/Notice/104131-2026', '2026-12-23'),

  (220, 'Bexley Council approved lists', 'supplier-list',
   'https://www.bexley.gov.uk/bexley-business-employment/business-services/contracts-tenders-and-procurement/how-tender-councils-higher-value-services-and-supply-needs/procurement-methods',
   'Bexley, London', 'UKI51',
   'Smaller building jobs for the council, with a list for pitched and flat roofing.',
   'Apply when the council advertises.',
   '{}', 'Membership of a trade organisation and registration with the Construction Industry Scheme, plus checks on finances, safety, equality and environmental policies.',
   null, null, false, 'Opens every three years, and new lists usually start on 1 June. Its page doesn’t say which year is next.',
   'https://www.bexley.gov.uk/bexley-business-employment/business-services/contracts-tenders-and-procurement/how-tender-councils-higher-value-services-and-supply-needs/procurement-methods', '2026-12-23'),

  (230, 'CHIC Roofing Framework', 'supplier-list',
   'https://app.panacea-software.com/chic/Login.aspx', 'See its notice', null,
   'Flat, pitched and specialist roofing for housing associations and councils.',
   'Register on Panacea, its tender site, to hear when it opens.',
   '{}', null, '4% of the work you win.', null, false,
   'Closed on 18 December 2026. It is an open framework, which means it takes new firms again later. We found no date.',
   'https://www.find-tender.service.gov.uk/Notice/103916-2026', '2026-12-23'),

  (240, 'Barcud Roofing and Solar Framework', 'supplier-list',
   'https://www.sell2wales.gov.wales/', 'Wales', 'UKL',
   'Pitched and flat roofs for Welsh housing associations.',
   'Register on Sell2Wales to hear when it opens.',
   '{}', null, null, null, false,
   'Closed on 14 August 2026. It is an open framework running to 2034, which means it takes new firms again later. We found no date.',
   'https://www.find-tender.service.gov.uk/Notice/068599-2026', '2026-12-23'),

  (250, 'LHC Roofing Systems Framework', 'supplier-list',
   'https://lse.lhcprocure.org.uk/media/3mthej3q/lhc_rs5_frameworkguide_v3.pdf',
   'England, Wales and Scotland', 'UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK, UKL, UKM',
   'Flat, pitched and metal roofing on homes, schools and other public buildings.',
   'Watch Find a Tender for the next one.',
   '{}', null, null, null, false,
   'The firms are already chosen, and it runs until October 2029. We found no date for the next one.',
   'https://lse.lhcprocure.org.uk/media/3mthej3q/lhc_rs5_frameworkguide_v3.pdf', '2026-12-23'),

  (260, 'Efficiency North roofing framework', 'supplier-list',
   'https://www.efficiencynorth.org/framework/roofing-systems-contractors/', 'See its page', null,
   'Flat and pitched roofing for its member landlords.',
   'Register your interest through “Become A Supplier” on its site.',
   '{}', null, null, null, false,
   'Its page says it ended in July 2026 and invites firms to register for the renewal. No date is given.',
   'https://www.efficiencynorth.org/framework/roofing-systems-contractors/', '2026-12-23')
on conflict do nothing;


-- ── A wider search of the UK, the same day ────────────────────────────────────

-- Lists set up under the old procurement law have to end by 23 February 2029
-- outside Scotland, so that date is used where a notice gives a later one.
insert into manual_sources
  (position, name, kind, url, area, places, what, how, asks, needs, fee, closes_on, source_url, checked_on)
values
  (12, 'Advantage South West roof repair and replacement', 'supplier-list',
   'https://procontract.due-north.com/Advert?advertId=7b490fd8-15a4-ea11-8103-005056b64545', 'See its notice',
   null,
   'Only roofing: repairs and new roofs, mainly on homes, for a group of housing associations.',
   'Register on ProContract, which is free, and apply from the notice.',
   '{}', 'We read a copy of its notice, not the original. The copy says £10 million of public liability insurance, so check that first.',
   null, '2029-02-23',
   'https://www.govmarket.uk/tender/roof-repair-and-replacement-services-for-predominantly-domestic-properties-dynamic-purchasing-system', '2026-12-23'),

  (14, 'Education Authority roofing works', 'supplier-list',
   'https://etendersni.gov.uk/epps/dps/prepareViewCfTDPSWS.do?resourceId=4874209', 'Northern Ireland',
   'UKN',
   'Only roofing: school roofs across Northern Ireland, for the Education Authority.',
   'Register on eTendersNI, find DSS11-ROOFING, then fill in its application form.',
   '{}', 'Three client references, each with a letter or email from the client, and questions on health and safety and your technical ability.',
   null, '2030-12-31',
   'https://www.eani.org.uk/procurement/current-procurement-activity-pipeline', '2026-12-23'),

  (16, 'CHIC All Under One Roof', 'supplier-list',
   'https://www.chicltd.co.uk/', 'Anywhere in the UK',
   'UK',
   'Repairs and planned work on homes for housing associations and councils. Roofing is lot 7.',
   'Email tenders@chicltd.co.uk and ask to join lot 7.',
   '{}', null,
   null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/015852-2026', '2026-12-23'),

  (25, 'Places for People Property Works', 'supplier-list',
   'https://www.delta-esourcing.com/delta/respondToList.html?accessCode=X857NJ733B', 'Anywhere in the UK',
   'UK',
   'Repairs and planned work for one of the largest housing associations and other public bodies. Roofing is in lot 5, External Fabric.',
   'Register on Delta eSourcing and choose lot 5.',
   '{ssip,turnover:1000000}', 'It runs a credit check.',
   '2% of the work you win.', '2036-06-30',
   'https://www.find-tender.service.gov.uk/Notice/039862-2026', '2026-12-23'),

  (35, 'YPO Building Envelope Services', 'supplier-list',
   'https://www.ypo.co.uk/news-and-events/news/launch-of-building-envelope-services-dps', 'Anywhere in the UK',
   'UK',
   'Work on schools, councils and other public buildings. Category 3 is roofing, soffits and gutters.',
   'Find Building Envelope Services (number 880) on the YPO supplier site and apply for category 3.',
   '{}', null,
   '1% of the work you win.', '2029-02-23',
   'https://www.ypo.co.uk/-/media/frameworks/facilities-management/880---building-envelope-services/880-building-envelope-services--user-guide-041224.ashx', '2026-12-23'),

  (45, 'LHC Repairs and Maintenance', 'supplier-list',
   'https://in-tendhost.co.uk/lhc/aspx/ProjectManage/72', 'England, Wales and Scotland',
   'UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK, UKL, UKM',
   'Roof repairs on homes, schools, hospitals and other public buildings. Roofing is lot 1a.',
   'Register on In-tend, which is free, and answer the questions for lot 1a.',
   '{}', 'A past job written up and backed by the client. It would like you to belong to a roofing trade body.',
   null, '2029-02-18',
   'https://www.find-tender.service.gov.uk/Notice/005759-2025', '2026-12-23'),

  (48, 'EN:Procure major and minor construction works', 'supplier-list',
   'https://procontract.due-north.com/Advert?advertId=62654bb8-caba-ee11-8127-005056b64545', 'Anywhere in the UK',
   'UK',
   'Pitched roofs, flat roofs, roof repairs and roofline have their own lots, 13 to 16. You choose the regions you work in.',
   'Register on ProContract, which is free, and apply for the roofing lots.',
   '{}', null,
   null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/005834-2025', '2026-12-23'),

  (75, 'Westworks Building Maintenance', 'supplier-list',
   'https://in-tendhost.co.uk/westworks/aspx/Home', 'See its notice',
   null,
   'Repairs and planned work for housing associations. Flat and pitched roofing is category 4, and you choose the postcodes you cover.',
   'Register on In-tend, which is free, and apply for category 4.',
   '{}', 'We only found its first notice, from 2019, so check that it still takes new firms before you spend time on it.',
   null, '2029-02-23',
   'https://www.contractsfinder.service.gov.uk/Notice/0a926d8c-9776-4beb-a748-e7e9d3394eea', '2026-12-23'),

  (85, 'Ministry of Justice minor works', 'supplier-list',
   'https://www.constructionline.co.uk/buyers/public-sector/ministry-of-justice/', 'England, Wales and Scotland',
   'UKC, UKD, UKE, UKF, UKG, UKH, UKI, UKJ, UKK, UKL, UKM',
   'Jobs up to £1 million, mostly under £500,000, on prisons and courts. Its notice lists roof work.',
   'Apply through Constructionline.',
   '{}', 'We only found its first notice, from 2021, so check that it still takes new firms before you spend time on it.',
   null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/022472-2021', '2026-12-23'),

  (101, 'United Utilities building and trades', 'supplier-list',
   'https://uk.eu-supply.com/app/rfq/rwlentrance_s.asp?PID=109621', 'North West England',
   'UKD',
   'Building repairs for the water company, with roofing named in lot 2.',
   'Register on EU Supply and answer its questionnaire.',
   '{}', null,
   null, '2034-12-13',
   'https://www.find-tender.service.gov.uk/Notice/092425-2026', '2026-12-23'),

  (102, 'Midland Heart repairs and maintenance', 'supplier-list',
   'https://in-tendhost.co.uk/midlandheart/aspx/Home', 'West Midlands',
   'UKG',
   'Repairs for one housing association’s own maintenance team. Roofing is lot 6.',
   'Register on In-tend, which is free. It says you can apply at any time, and again if you are turned down.',
   '{}', 'We only found its first notice, from 2020, so check that it still takes new firms before you spend time on it.',
   null, '2029-02-23',
   'https://www.contractsfinder.service.gov.uk/Notice/f8560a5f-a8d5-4a5c-b746-621adffb5920', '2026-12-23'),

  (103, 'Bromford contractor works', 'supplier-list',
   'https://in-tendhost.co.uk/bromford', 'West Midlands',
   'UKG',
   'Repairs for one housing association. Roofing is category 7.',
   'Register on In-tend, which is free, and apply for category 7.',
   '{}', 'Bromford has since merged and set up a newer list that doesn’t name roofing, so check that this one still takes new firms.',
   null, '2029-02-23',
   'https://www.contractsfinder.service.gov.uk/Notice/a62e8143-dbd4-464c-8358-a92e54379391', '2026-12-23'),

  (104, 'Acivico building and repairs', 'supplier-list',
   'https://in-tendhost.co.uk/acivico/aspx/home', 'West Midlands',
   'UKG',
   'Repairs and building work for a company owned by Birmingham City Council. Roofing is category 2.',
   'Register on In-tend, which is free, and apply for category 2.',
   '{}', 'We only found its first notice, from 2022, so check that it still takes new firms before you spend time on it.',
   null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/026093-2022', '2026-12-23'),

  (105, 'Aspire Housing maintenance works', 'supplier-list',
   'https://in-tendhost.co.uk/aspirehousing/aspx/Home', 'Staffordshire and Cheshire',
   'UKG2, UKD6',
   'Re-roofing, repairs, leadwork, chimneys and gutters for one housing association. Roofing is lot 7.',
   'Register on In-tend, which is free, and apply for lot 7.',
   '{}', 'We only found its first notice, from 2024, so check that it still takes new firms before you spend time on it.',
   null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/000297-2024', '2026-12-23'),

  (106, 'East Midlands Homes maintenance', 'supplier-list',
   'https://www.emh.co.uk/about-us/our-people/work-for-us/suppliers/maintenance-market/', 'East Midlands',
   'UKF',
   'Repairs for one housing association, including smaller jobs. Roofing is one of its trades.',
   'Fill in the application form on its page and email it back. Register on myTenders too for jobs over £30,000.',
   '{}', null,
   null, null,
   'https://www.find-tender.service.gov.uk/Notice/034967-2025', '2026-12-23'),

  (107, 'Accent Housing works and repairs', 'supplier-list',
   'https://procontract.due-north.com/Advert/Index?advertId=0897a006-7a6d-ec11-8110-005056b64545', 'Most of England',
   'UKC, UKD, UKE, UKF, UKH, UKI, UKJ',
   'New roofs and roof repairs for one housing association. Roofing is lot 5.',
   'Register on ProContract, which is free, and apply for lot 5.',
   '{}', 'We only found its first notice, from 2022, so check that it still takes new firms before you spend time on it.',
   null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/000123-2022', '2026-12-23'),

  (108, 'Westmorland and Furness Council minor works', 'supplier-list',
   'https://procontract.due-north.com/Advert/Index?advertId=3722e413-c612-ef11-812b-005056b64545', 'Westmorland and Furness, Cumbria',
   'UKD12',
   'Roof repairs and new roofs for the council, up to £100,000. Roofing is lot 3.',
   'Register on The Chest, which is free, and look for DN724161.',
   '{}', 'Its title says it runs until 2028. We only found its first notice, from 2024, so check that it still takes new firms before you spend time on it.',
   null, null,
   'https://www.find-tender.service.gov.uk/Notice/015531-2024', '2026-12-23'),

  (109, 'Epping Forest repairs (Qualis)', 'supplier-list',
   'https://www.delta-esourcing.com/respond/99VZB4297H', 'Epping Forest, Essex',
   'UKH3',
   'Repairs and maintenance in the council’s area, with roofing and guttering named.',
   'Register on Delta eSourcing and answer its questionnaire.',
   '{}', null,
   null, '2035-09-01',
   'https://www.find-tender.service.gov.uk/Notice/036864-2025', '2026-12-23'),

  (112, 'University of Greenwich minor works', 'supplier-list',
   'https://www.delta-esourcing.com/respond/44ZTF6Q46Z', 'South East London and Kent',
   'UKI, UKJ',
   'Building jobs on university sites. Roofing is lot 10.',
   'Register on Delta eSourcing and apply for lot 10.',
   '{}', 'Proof that you can do the work in the lot. It checks your finances later, for each job.',
   null, '2029-01-31',
   'https://www.find-tender.service.gov.uk/Notice/006956-2025', '2026-12-23'),

  (114, 'Arun Council property repairs', 'supplier-list',
   'https://www.arun.gov.uk/housing-procurement', 'Arun, West Sussex',
   'UKJ2',
   'Roofs and roofline on council homes and blocks. Roofing is category 4.',
   'Register on In-tend, which is free, and search for 036063. The council says it answers in 10 working days.',
   '{}', null,
   null, '2029-02-23',
   'https://www.arun.gov.uk/housing-procurement', '2026-12-23'),

  (116, 'Plymouth Community Homes building works', 'supplier-list',
   'https://uk.eu-supply.com/app/rfq/rwlentrance_s.asp?PID=100131', 'Plymouth',
   'UKK41',
   'Building work for one housing association. Its notice lists roof repair.',
   'Register on EU Supply and answer its questionnaire.',
   '{ssip}', null,
   null, '2028-11-21',
   'https://www.find-tender.service.gov.uk/Notice/075599-2025', '2026-12-23'),

  (118, 'L&Q new-build roofing', 'supplier-list',
   'https://in-tendhost.co.uk/lqsupplychainmanagement/aspx/', 'London and the South East',
   'UKI, UKJ',
   'Only roofing, and only on the new homes this housing association builds itself.',
   'Register on In-tend, which is free, and answer its questionnaire.',
   '{}', 'It checks your credit score, and suspends firms with a low one.',
   null, '2027-07-11',
   'https://www.contractsfinder.service.gov.uk/Notice/4583b10c-5c99-41e8-8ca9-667567c53812', '2026-12-23'),

  (122, 'Bield Housing repairs and maintenance', 'supplier-list',
   'https://www.publiccontractsscotland.gov.uk/', 'Scotland',
   'UKM',
   'Repairs for one housing association. Roofing and render is lot 6.',
   'Register on Public Contracts Scotland, which is free, and search for Bield.',
   '{}', 'Its first round closed in August 2026. This kind of list should keep taking firms, but ask Bield first.',
   null, null,
   'https://www.find-tender.service.gov.uk/Notice/065783-2026', '2026-12-23'),

  (124, 'Orkney Council construction works', 'supplier-list',
   'https://www.publiccontractsscotland.gov.uk/Search/Search_Switch.aspx?ID=809628', 'Orkney, Scotland',
   'UKM65',
   'Work on council buildings. Roofing is lot 3, and this has replaced the council’s approved list.',
   'Register on Public Contracts Scotland, which is free, and search for Orkney Islands Council.',
   '{}', 'A minimum turnover, which is in its notice.',
   null, '2030-06-17',
   'https://www.find-tender.service.gov.uk/Notice/057551-2025', '2026-12-23'),

  (126, 'Aberystwyth University and partners minor works', 'supplier-list',
   'https://etenderwales.bravosolution.co.uk/', 'West Wales',
   'UKL1',
   'Building jobs for the university, Ceredigion Council, a housing association and the police. Its notice lists roof repair.',
   'Register on eTenderWales and look for the Minor Works list.',
   '{}', 'We only found its first notice, from 2022, so check that it still takes new firms before you spend time on it.',
   null, '2029-02-23',
   'https://www.find-tender.service.gov.uk/Notice/023969-2022', '2026-12-23')
on conflict do nothing;
