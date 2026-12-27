# The quote and the safety plan for a job

Both are on the job's own page, as closed sections. A job the firm added gets both. A
tender from Find work gets the safety plan once it is marked as won. They are saved in
`job_paperwork`, one row for each firm and job. Researched on 2026-12-24.

## The quote

The firm types every word and figure. No AI touches it.

- **VAT.** Prices are typed without VAT and the total is shown with it. Between two VAT
  registered firms in the Construction Industry Scheme, the
  [reverse charge](https://www.gov.uk/guidance/vat-reverse-charge-technical-guide)
  usually applies, so the main contractor pays the VAT to HMRC.
- **Homeowners can cancel.** A contract agreed at someone's home or at a distance
  usually comes with 14 days to cancel, and not telling them is an offence. The trader
  must give its name, address and the total price, and may only start early if the
  customer asks in writing. A repair the customer called the firm out for urgently is
  the exception.
  [Business Companion](https://www.businesscompanion.info/en/quick-guides/off-premises-sales/consumer-contracts-off-premises-sales?region=england)
  has the rules. So the firm must say what kind of customer it is, and the notice and
  forms are added for a homeowner.

## The safety plan

The statements are in `lib/safety-plan.ts`. The firm ticks what it will do. Nothing is
ticked for it, and a danger can't be left open: it is either dealt with or marked as not
on this job. Falling off the edge can't be marked as absent.

- **Who writes one.** The only contractor, or the principal one, must
  [draw up a construction phase plan](https://hse.gov.uk/construction/cdm/faq/ccp.htm)
  before work starts. Under a main contractor, the firm gives a risk assessment and
  method statement for its own part, so the title and introduction change.
- **What it covers.** The headings follow
  [HSE's one-page template for small jobs](https://warwick.ac.uk/services/estates/h_and_s/contractors/cdm/cis80.pdf).
- **Edges, fragile roofs and short jobs.**
  [HSE's roof work page](https://hse.gov.uk/construction/safetytopics/roofwork.htm).
- **Ladders.** [HSE's ladder guidance](https://hse.gov.uk/work-at-height/ladders/types-of-ladder.htm).
- **Reporting accidents.** The plan names the Health and Safety Executive
  [for Northern Ireland](https://www.hseni.gov.uk/articles/accident-reporting) when the
  job is there.
- **Hot work.** The roofing federation's
  [guidance on heat](https://nfrc.co.uk/asset/250939FB-D43B-4AAB-AADF7B4F419BA087): a
  permit, an extinguisher and a fire watch, breaks included.
- The points on asbestos, lead, dust, lifting, electricity, solvents and working alone
  are common practice, written without a source for each.

## Limits

- No safety adviser or solicitor has checked the wording. Have both read it.
- Both come as Word files, not PDFs. The firm sends them itself.
