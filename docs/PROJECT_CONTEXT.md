# Project context

What this product is for, what has been decided, what is open, and how the code is
laid out. Read this first. When any of it changes, update it in the same pull
request.

## Goal

Trades businesses such as scaffolders and builders miss council work because
finding and answering tenders is slow and unfamiliar. The product finds the
tenders that suit them, helps them write the response, keeps that response, and
charges only if they win.

## The flow

1. The business picks its trade and fills in its details once.
2. It sees open tenders that match.
3. It opens one. The app pulls out the buyer's questions and drafts answers from
   the business's own details and documents. The business edits and approves them.
4. It agrees to the no-win-no-fee terms and downloads the response.
5. It submits on the buyer's portal. The app can't do this step: buyers require
   the supplier to submit through their own account.
6. It records the result. After a win it records each payment it receives, and
   each payment creates a fee.

## Decided

| Decision                                                               | Date       |
| ---------------------------------------------------------------------- | ---------- |
| Focus on trades businesses bidding for council work                    | 2026-12-22 |
| No win, no fee: 3% on a win, whatever the value                        | 2026-12-22 |
| The 3% is charged on each payment the business receives, as it arrives | 2026-12-22 |
| Search more portals than the original four tender feeds                | 2026-12-22 |
| The site is for roofers. Everything else has its own section           | 2026-12-22 |

## Built on an assumption, easy to change

- The fee is on payments excluding VAT, and includes contract extensions and
  framework orders.
- The terms are agreed for each tender, before the Word export. Drafts stay
  visible without agreeing.
- The business reports its own result and payments. Nothing checks either yet.

## Open

- Which portals to connect next. eTendersNI uses a CAPTCHA and Delta needs a
  login, so the `manual_sources` table links to them instead.
- Whether a percentage fee is allowed on grants. The fee applies to tenders only.
- The wording in `lib/win-fee.ts` is a draft. It needs a solicitor before
  `WIN_FEE_ENABLED` is turned on.
- How fees are collected. Today an operator marks the fee on each payment
  invoiced or paid on `/admin`; no payment is taken.

## Ideas worth doing next

- Check reported results against published award notices, which already arrive in
  the tender feeds, and prompt when a tender the business answered is awarded.
- Fill in the buyer's own pricing form. Today the firm downloads it, completes it
  and sends it with the response.
- Read old `.doc` files. Some buyers still use them, and the firm has to save
  them as `.docx` first.

## Working on the code

### Commands

```bash
npm ci
npm run dev
npx tsc --noEmit && npm run lint
OPENAI_API_KEY=ci-dummy npx vitest run --exclude tests/opportunity-filters.test.ts
```

`opportunity-filters.test.ts` queries the live catalog and needs real keys.
Pushing to `main` deploys to production.

### Where things are

| Area                                       | Path                                                         |
| ------------------------------------------ | ------------------------------------------------------------ |
| Tender sources, sync, matching             | `lib/procurement/` (`connectors/` has one per portal)        |
| Source schedule, archive, health           | `lib/catalog/`, see `docs/SOURCE_CATALOG.md`                 |
| CPV code comparison                        | `lib/procurement/cpv.ts`                                     |
| Places: codes, regions, counties          | `lib/procurement/places.ts`                                  |
| Trades: codes, services, keywords          | `lib/trades.ts`                                              |
| The roofing focus                          | `lib/focus.ts`                                               |
| Menu, and what is under "Everything else"  | `components/nav-items.tsx`                                   |
| Win fee: rate, terms, rules                | `lib/win-fee.ts`, `app/api/opportunities/[id]/win-fee/`      |
| Grant sources and applications             | `lib/grants/`                                                |
| Business profile                           | `app/profile/`, scored by `lib/setup-flow.ts`                |
| Tender response (questions, answers, DOCX) | `app/opportunities/[id]/rfp/`, `lib/export-response-docx.ts` |
| Supplier lists: checklist, policies, pack  | `app/supplier-lists/`, `lib/supplier-pack/`                  |
| Look of every Word file, and branding      | `lib/docx-kit.ts`, `lib/brand.ts`                            |
| Drafting answers from evidence             | `lib/retrieval.ts`, `lib/generation.ts`                      |
| AI model names                             | `lib/openai.ts`                                              |
| Database                                   | `supabase/migrations/`, applied on merge                     |

### Rules that aren't obvious from the code

- The main menu is only the roofing journey. A page for anything else goes in
  `NAV_EXTRA_GROUPS`. `/opportunities` lists roofing tenders and `/all-tenders`
  lists every trade; both use `components/TenderBrowser.tsx`.
- `/pricing` shows the win fee when it is on, and otherwise sends people to
  `/plans`, the older monthly prices.
- API routes use the service role, which bypasses row-level security. Every query
  on business data must filter by `getRequestOrgId()`.
- Merging to `main` also runs new migrations on the live database. Read
  `docs/DATABASE_CHANGES.md` before adding one.
- The firm's profile is a source for every tender answer (`lib/profile-facts.ts`),
  unless the bid is for a client. The AI never states a price, makes a promise or
  signs anything: the firm does. It marks what it doesn't know as `[ADD: …]`, and
  an answer with one of those can't be approved.
- Every AI feature uses `CHAT_MODEL` in `lib/openai.ts`. When changing it, run a
  real tender through it and read the answers. OpenAI switches `gpt-4o-mini` off
  on 14 January 2027, so don't go back to it.
- Questions are pulled out again whenever a tender file is added. Save them only
  through `saveQuestions`, which never deletes a question that has an answer.
- A tender's own files are shared between firms. A file a firm uploads is private
  to it (`org_tender_documents`), so read both with `getOpportunityTenderTexts`.
- The roofing preset (`lib/response-preset.ts`) is a set of headings with what a
  good answer covers. A firm can start from it, and it also guides the draft when
  a roofing buyer asks about the same thing. After changing it, draft a real
  tender and read the answers. `docs/ROOFING_PRESET.md` says where it came from.
- A firm's policies (`lib/supplier-pack/policies.ts`) hold only what it ticked.
  Nothing is ticked for it and no AI writes them, because it signs them. Never
  reuse or rename a statement's id. `docs/SUPPLIER_PACK.md` has the sources.
- A firm's logo and colour go on its pack and its tender responses, but not on a
  bid it writes for a client.
- "Approved only" is the Word file for the buyer. Notes, counts and labels go in
  the working copy only.
- `region` and `buyer_region` hold what the source gave, often a code such as
  `UKG13`. Compare and show them with `lib/procurement/places.ts`.
- Compare CPV codes with `matchCpvCodes`, never `===`. They are a hierarchy.
- A new tender portal is a `ProcurementSourceConnector` that normalises to
  `NormalizedOpportunity`, plus a row in `sources`. Check the portal's terms allow
  automated reading first.
- ProContract has no API, so `connectors/procontract.ts` reads its public pages
  slowly, one at a time. Its robots.txt allows this and its terms don't mention it.
  Never store the contact names or emails shown there. A deadline extended after
  we read a notice isn't picked up.
- Lists of live tenders must filter `replaced_by is null`. Older versions and
  copies of a tender stay in the table because saved bids point at them.
- A source's `last_successful_sync_at` means "everything up to here is stored".
  Only move it when a whole window has been read.
- `win_fee_agreements` and `win_fee_payments` are financial records. Never
  recalculate or delete a signed agreement or an invoiced payment, and bump `WIN_FEE_TERMS_VERSION` when the wording changes.
- Text users see is plain English for people who don't write bids for a living.

### Older documents

`HANDOVER.md`, `docs/market-wedge-strategy-v3/` and
`docs/claude-code-bid-intelligence/` describe an earlier direction (bid agencies
serving IT and cyber suppliers). They are useful for why the code is the way it
is, not for what to build next.
