# Where the supplier pack comes from

`/supplier-lists` helps a small roofing firm with the paperwork for joining a
supplier list. Researched on 2026-12-23.

## What lists ask for

| Asked for                                                                 | Seen in                                                                                                                                                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Up to three past jobs, a contact for each, insurance, safety arrangements | [A council's sample supplier questionnaire](https://www.eastsuffolk.gov.uk/assets/Your-Council/Supplying-the-council/Sample-Procurement-Specific-Questionnaire-ITT-PartB.pdf)                     |
| Two years of accounts, policies, safety scheme, waste carrier licence     | [Common Assessment Standard, version 4.0](https://www.designingbuildings.co.uk/w/images/c/c4/Common-Assessment-Standard-Question-Set-Version-4.0.pdf), the standard assessment for building firms |
| Accident and enforcement history                                          | [Constructionline's supplier checklist](https://www.constructionline.co.uk/wp-content/uploads/2025/06/CL-Gold-Platinum-Supplier-Checklist-Guide-July-2025.pdf)                                    |

## The lists and frameworks

The page has two tabs: the lists to join, and the firm's paperwork
(`?tab=paperwork`).

**Standing lists** are rows in `manual_sources` with the kind `supplier-list`.
Each has the page or notice we read (`source_url`) and the day we read it
(`checked_on`), and both show on the page. An empty field means we don't know,
and the page says so. The site adds lists it finds, closes ones that end and notices
changes by itself: see "How supplier lists stay current" in
[SOURCE_CATALOG.md](SOURCE_CATALOG.md). Entry rules and costs still need a person to
read them. Change them in a new migration.

| Column                 | Holds                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `asks`                 | Entry rules we can compare with the firm's details. The codes are in `lib/supplier-pack/match.ts` |
| `needs`                | Rules we can only state in words                                                                  |
| `places`               | Region codes, such as `UKG, UKL`. `UK` means everywhere                                           |
| `closes_on`, `is_open` | The last day to apply, and whether it takes applications now                                      |
| `reopen_watch`         | For a closed list, how to spot its next round in official notices                                 |
| `opens_next`           | For a closed list, what is known about when it opens again. Required when it is closed            |

**Frameworks with a deadline** come from the tenders we already collect: live or
announced ones that name roofing in the title, a lot or the description. New ones
appear by themselves.

What to know about the lists, checked on 2026-12-23 and 2026-12-24:

- There are 52: 46 taking applications and 6 closed. Five were added in a second
  search the same day: Nottinghamshire councils, Orbit, Coventry University, Plymouth
  Council's energy efficiency list and Fife Housing Group.
- Entry rules are filled in for 13 open lists: Procurement for Housing's roofing
  market, Places for People, Powys, Telford, Plymouth Community Homes, Southwark,
  Westmorland and Furness, Orkney, Ministry of Justice, Chelmsford, LHC, Westworks
  and Shropshire. For the other 33 we read the official notices and any public guide
  again on 2026-12-24 and found no full set, usually because they sit behind
  registration.
- Westworks' rules come from the
  [invitation attached to its notice](https://www.contractsfinder.service.gov.uk/Notice/Attachment/d8f74780-fdb7-4d00-8908-4b3b2dd530d6).
  Barcud's plan to open again is in its
  [invitation to tender](https://www.sell2wales.gov.wales/Assets/NoticeBuilder_FileDownload.aspx?id=371634).
- For nine we found only the first notice, from 2019 to 2024 (Westworks, Ministry
  of Justice, Midland Heart, Acivico, Aspire, Accent, Westmorland and Furness,
  Aberystwyth and Fife Housing Group). Their entries tell the firm to check first. Confirm these with the
  buyer when you can.
- Advantage South West's insurance rule comes from a copy of its notice on
  govmarket.uk, Aberdeenshire's from our copy of the Public Contracts Scotland
  notice, and Telford's from its November 2023 guide.
- Lists set up under the Public Contracts Regulations 2015 end by 23 February 2029,
  so we show that date where a notice gives a later one. Scotland has its own rules.
- Some buyers' pages were read as a summary or a stored copy, not directly.

How the search was done: every notice of a new dynamic market on Find a Tender, and
searches for roofing on Find a Tender and Contracts Finder across the UK. What it
can miss:

- Approved lists that a small council keeps on its own site.
- Smaller Scottish and Welsh lists, because Public Contracts Scotland and Sell2Wales
  couldn't be searched directly. Larger ones are on Find a Tender too.
- Northern Ireland lists beyond the Education Authority's, because eTendersNI can't
  be read automatically.

Left out on purpose:

- No roofing named: Newport's approved list for home adaptations, New Forest's
  accredited builders, East Suffolk's and Babergh's adaptation lists, Flagship's
  building works, and the Bishop Wilkinson schools list.
- Ended or closing: North Tyneside's DPS 85, the EEM property maintenance DPS, the
  Airedale NHS list, and Kirklees' standing list, which stops on 15 January 2027.
- No sign that they still run: Gateshead (its page gives an end date of March 2025), Brighton, Islington and
  Shoreditch Housing Association, and Mid and South Essex NHS.
- Roofing not named: Crescent Purchasing Consortium minor works, Procure Plus,
  Prosper, First Choice Homes Oldham, the government's housing maintenance
  agreement, and Procurement for Housing's responsive repairs.
- For large contractors or utilities: National Grid, Cadent and Achilles UVDB.

## Which certificate to get next

`lib/supplier-pack/next-certificate.ts` tries each certificate on the firm and counts
the open lists in its area whose certificate rules it would then meet. It counts only
lists whose rules we have read, and the page says how many that is. It doesn't suggest
Constructionline Silver or Gold until the firm has a safety certificate, and leaves out
lists the firm has applied to. Insurance, turnover and past jobs are not counted.

## What puts roofers off joining (internal)

These notes are for us, not for roofers. They were on the Supplier lists page
until December 2026, when they were taken off because the site should speak to
roofers, not about them. Don't put them back on a page a roofer sees.

- "I haven't got time for all this paperwork." Most lists ask for the same things:
  details, insurance, past jobs and policies. The firm enters them once under My
  paperwork and reuses them. The policies are written from boxes it ticks.
- "We're too small." Firms with fewer than five employees don't have to write down
  a health and safety policy by law. Buyers often still ask, and the standard
  assessment for building firms accepts a short statement from a firm that size.
- "Will it cost me anything to join?" On dynamic markets, public buyers can't charge
  to join. Some take a percentage from firms that win work. Utility companies and
  private lists can have other rules.
- "Do I have to buy more insurance first?" Not usually to join a dynamic market.
  Buyers can't insist that cover for a contract is in place before they award it,
  but the firm must be able to get it. Anyone who employs people already needs
  employers' liability cover.
- "My accounts aren't audited." That's normal for a small firm. On a dynamic market,
  buyers can't ask for audited accounts if the law doesn't make the firm have them.
- "What if I say something that isn't true?" Nothing is ticked for the firm, and only
  what it ticks goes in. It should read each policy before signing, because a buyer
  can check that it does what the policy says.
- "Does joining mean I'll get work?" No. It means being asked. The firm then competes
  for each job, and can turn down any that don't suit it unless the list's rules say
  otherwise.

Where the answers come from:

- Joining fees, audited accounts and insurance before award: paragraphs 17 and 29
  of the [government guidance on dynamic markets](https://www.gov.uk/government/publications/procurement-act-2023-guidance-documents-define-phase/guidance-dynamic-markets-html).
  They cover dynamic markets run by public buyers, not every supplier list.
- Written safety policy only from five employees: [HSE](https://www.hse.gov.uk/simple-health-safety/policy/).
- £5 million employers' liability: [GOV.UK](https://www.gov.uk/employers-liability-insurance).
- Safety scheme prices: [a comparison dated October 2026](https://thesitebook.co.uk/guides/ssip-accreditation-small-builders). Check them again before relying on them.
- That time and complexity put small builders off:
  [a Federation of Master Builders survey](https://www.local.gov.uk/sites/default/files/documents/fmb-report-improving-publ-f30.pdf)
  from 2013. We haven't asked roofers ourselves.

## The policies

The safety policy follows HSE's three parts: intent, responsibilities and
arrangements. Its roof work points come from
[HSE's roof work page](https://www.hse.gov.uk/construction/safetytopics/roofwork.htm).
The other six are the policies that the Common Assessment Standard asks for. The
wording is ours, and no safety adviser or solicitor has checked it.

## Limits

- The firm applies on the buyer's site. The app can't do that step.
- No list's own form has been filled in end to end with this pack yet.
- Certificates and accounts are ticked off here, not stored.
