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
and the page says so. Nothing updates these rows by itself, so read the sources
again now and then, and change them in a new migration.

| Column                 | Holds                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `asks`                 | Entry rules we can compare with the firm's details. The codes are in `lib/supplier-pack/match.ts` |
| `needs`                | Rules we can only state in words                                                                  |
| `places`               | Region codes, such as `UKG, UKL`. `UK` means everywhere                                           |
| `closes_on`, `is_open` | The last day to apply, and whether it takes applications now                                      |
| `opens_next`           | For a closed list, what is known about when it opens again. Required when it is closed            |

**Frameworks with a deadline** come from the tenders we already collect: live or
announced ones that name roofing in the title or a lot. New ones appear by
themselves.

What to know about the first set, checked on 2026-12-23:

- Entry rules are filled in for four open lists: Procurement for Housing's
  roofing market, Powys, Telford and Southwark. For the other 11 we didn't find
  them, usually because they sit behind registration.
- Telford's rules come from its November 2023 guide, and Southwark's page was
  last updated in July 2024.
- Aberdeenshire's details come from our copy of the Public Contracts Scotland
  notice. We couldn't open the notice itself.
- Some buyers' pages were read as a summary or a stored copy, not directly.

## The answers to roofers' worries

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
