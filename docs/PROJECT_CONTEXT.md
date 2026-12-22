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
6. It records the result. A win creates the fee.

## Decided

| Decision                                                              | Date       |
| --------------------------------------------------------------------- | ---------- |
| Focus on trades businesses bidding for council work                   | 2026-12-22 |
| No win, no fee: 3% of the tender's value on a win, whatever the value | 2026-12-22 |
| Search more portals than the current four tender feeds                | 2026-12-22 |

## Built on an assumption, easy to change

- The fee is based on the value awarded to that business, excluding VAT. On a
  framework it is the value of orders received.
- The terms are agreed for each tender, before the Word export. Drafts stay
  visible without agreeing.
- The business reports its own result. Nothing checks it against award notices yet.

## Open

- Which trade to lead with. Research recommends roofing: about 37 focused tenders
  in 13 weeks on Find a Tender, with a median value near £300,000.
- Which portals to connect. None beyond the four feeds is clear to read
  automatically yet: ProContract's terms don't mention it (ask Proactis first),
  eTendersNI uses a CAPTCHA and Delta needs a login. `lib/portals.ts` links to
  them instead.
- Whether the 3% applies to the value awarded or to payments as they are received.
- Whether a percentage fee is allowed on grants. The fee applies to tenders only.
- The wording in `lib/win-fee.ts` is a draft. It needs a solicitor before
  `WIN_FEE_ENABLED` is turned on.
- How fees are collected. Today an operator marks each one invoiced or paid on
  `/admin`; no payment is taken.

## Ideas worth doing next

- Check reported results against published award notices, which already arrive in
  the tender feeds, and prompt when a tender the business answered is awarded.
- Draft with a stronger model. `lib/openai.ts` uses `gpt-4o-mini` for answers.
- The public pages and demo data still describe an IT and cyber audience.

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
| CPV code comparison                        | `lib/procurement/cpv.ts`                                     |
| Trades: codes, services, keywords          | `lib/trades.ts`                                              |
| Win fee: rate, terms, rules                | `lib/win-fee.ts`, `app/api/opportunities/[id]/win-fee/`      |
| Grant sources and applications             | `lib/grants/`                                                |
| Business profile                           | `app/profile/`, scored by `lib/setup-flow.ts`                |
| Tender response (questions, answers, DOCX) | `app/opportunities/[id]/rfp/`, `lib/export-response-docx.ts` |
| Drafting answers from evidence             | `lib/retrieval.ts`, `lib/generation.ts`                      |
| AI model names                             | `lib/openai.ts`                                              |
| Database                                   | `supabase/migrations/`, numbered, applied by hand            |

### Rules that aren't obvious from the code

- API routes use the service role, which bypasses row-level security. Every query
  on business data must filter by `getRequestOrgId()`.
- Migrations are additive and safe to run twice. Apply one before deploying code
  that needs it.
- Compare CPV codes with `matchCpvCodes`, never `===`. They are a hierarchy.
- A new tender portal is a `ProcurementSourceConnector` that normalises to
  `NormalizedOpportunity`, plus a row in `sources`. Check the portal's terms allow
  automated reading first.
- `win_fee_agreements` is a financial record. Never recalculate or delete a signed
  row, and bump `WIN_FEE_TERMS_VERSION` when the wording changes.
- Text users see is plain English for people who don't write bids for a living.

### Older documents

`HANDOVER.md`, `docs/market-wedge-strategy-v3/` and
`docs/claude-code-bid-intelligence/` describe an earlier direction (bid agencies
serving IT and cyber suppliers). They are useful for why the code is the way it
is, not for what to build next.
