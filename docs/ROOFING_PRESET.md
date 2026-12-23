# Where the roofing preset comes from

`lib/response-preset.ts` holds 12 headings. Researched on 2026-12-23.

## Headings: what buyers ask

Taken from the written questions and award criteria in these published tenders:

| Tender                                                                                                                                      | Price share | What the firm writes about                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------- |
| [Sports hall flat roof, Isles of Scilly](https://www.contractsfinder.service.gov.uk/Notice/Attachment/eaba5e3a-0536-49d8-b7c2-4c2e0c3defd1) | 70%         | Approach, safety, risks                                                    |
| [Roof works, buyer not named](https://www.contractsfinder.service.gov.uk/Notice/Attachment/d5da57f4-11c5-4858-b11f-e9e3af1daa17)            | 70%         | Health and safety, roof design                                             |
| [Library roof, St Ives](https://www.contractsfinder.service.gov.uk/Notice/Attachment/b205fe7e-8606-4806-98d6-e0df41c45f6b)                  | 50%         | Team, track record, social value, start date                               |
| [Church roof, Hull](https://www.contractsfinder.service.gov.uk/Notice/Attachment/6d566c39-54af-4916-a174-2b5f2de080f4)                      | 50%         | Past contracts                                                             |
| [Theatre roof, Hyndburn](https://www.find-tender.service.gov.uk/Notice/Attachment/A-5322)                                                   | 40%         | Team, case studies, programme                                              |
| [Pine Grove atrium roof](https://www.contractsfinder.service.gov.uk/Notice/Attachment/ff382cf9-48a2-47b9-8b80-d5a9d1e57670)                 | 20%         | 21 short points, from safety to waste and aftercare                        |
| [Bramley House, Kensington and Chelsea](https://www.contractsfinder.service.gov.uk/Notice/Attachment/7aa75283-16fc-406e-9ec9-cae24cce5f68)  | 20%         | Staff, quality, risk, residents, sustainability, social value, roof system |

The first heading, "Why choose us", is ours. It is the page a buyer reads first.

Price has no heading, because the firm sets its own price on the buyer's form.

## How answers are built

From bid writers' worked examples
([1](https://cleantender.co.uk/resources/guides/bid-writing-examples-uk),
[2](https://www.tenderconsultants.co.uk/examples-of-bid-writing/),
[3](https://thorntonandlowe.com/good-and-bad-responses-to-tender-questions/)) and the
[government supplier guide](https://www.gca.gov.uk/how-to-supply/write-effective-bids):
answer first, then the method, the proof, the risk, and how the buyer can check.

## Voice and layout

A response has to read as if the owner wrote it, and look like a good company sent it.

- The voice is set by a short example in `answerGuide`, from another trade so that no
  fact in it could pass for a roofer's. Phrases in the example get copied, so keep it
  away from roofing.
- Answers use a few marks (`###`, `-`, `>`, `**`, and tables). `lib/answer-format.ts`
  reads them for both the page and the Word file.
- `lib/export-response-docx.ts` builds the Word file from `lib/docx-kit.ts`. Line spacing needs its rule spelled
  out and the ZIP must not list folders, or some viewers overlap lines or refuse the file.

## Limits

- The AI's drafts are flatter than a good writer's, and repeat themselves between
  headings. Someone should read the whole response before it goes.

- No real winning roofing response was found online. Check the preset against one
  when a roofer can share theirs.
- The suggested lengths are a judgement, based on the 300 to 500 word limits that
  buyers commonly set.
