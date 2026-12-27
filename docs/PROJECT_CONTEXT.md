# Project context

What this product is for, what has been decided, what is open, and how the code is
laid out. Read this first. When any of it changes, update it in the same pull
request.

## Goal

Trades businesses such as scaffolders and builders miss council work because
finding and answering tenders is slow and unfamiliar. The product finds the
tenders that suit them, helps them write the response and keeps that response. It
costs £20 a month for each company.

## The flow

1. The business picks its trade and fills in its details once.
2. It sees open tenders that match.
3. It opens one. The app pulls out the buyer's questions and drafts answers from
   the business's own details and documents. The business edits and approves them.
4. It starts the £20 a month plan, if it hasn't already, and downloads the response.
   Most buyers keep their documents behind a sign-in. The app says which site a job is
   on, how to sign up and where the files are, then reads the files the firm adds.
5. It submits on the buyer's portal. The app can't do this step: buyers require
   the supplier to submit through their own account.
6. It says how the bid went. A won job keeps its key dates and can become a past job.
   A lost one keeps why, for the next bid to that buyer.

## Decided

| Decision                                                       | Date       |
| -------------------------------------------------------------- | ---------- |
| Focus on trades businesses bidding for council work            | 2026-12-22 |
| £20 a month for each company, one fee. Replaces the 3% win fee | 2026-12-23 |
| Search more portals than the original four tender feeds        | 2026-12-22 |
| The site is for roofers. Everything else has its own section   | 2026-12-22 |
| It must be clear and easy to use, with as little as possible   | 2026-12-23 |
| It is called RoofTenders. Look and voice: `docs/BRAND.md`      | 2026-12-23 |

## Built on an assumption, easy to change

- Finding tenders and drafting answers is free, even for guests. The plan is needed
  to download: tender responses, supplier packs and every other export.
- One fee covers everyone in a firm's account and every tender. A second account
  with the same company number can't start its own plan.
- A firm whose card fails keeps its downloads while Stripe retries the payment.

## Open

- Which portals to connect next. eTendersNI uses a CAPTCHA and Delta needs a
  login, so the `manual_sources` table links to them instead.
- Charging is off until `STRIPE_SECRET_KEY` is set in Vercel.

## Ideas worth doing next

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

| Area                                        | Path                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Tender sources, sync, matching              | `lib/procurement/` (`connectors/` has one per portal)                                     |
| Source schedule, archive, health            | `lib/catalog/`, see `docs/SOURCE_CATALOG.md`                                              |
| CPV code comparison                         | `lib/procurement/cpv.ts`                                                                  |
| Places: codes, regions, counties            | `lib/procurement/places.ts`                                                               |
| Trades: codes, services, keywords           | `lib/trades.ts`                                                                           |
| The roofing focus                           | `lib/focus.ts`                                                                            |
| Which jobs suit one firm                    | `lib/firm-jobs.ts`                                                                        |
| How well a job suits a firm, read by the AI | `lib/job-fit.ts`, `lib/job-fit-ai.ts`, `lib/job-fit-store.ts`, `lib/best-for-you.ts`      |
| Menu, and what is under "Everything else"   | `components/nav-items.tsx`                                                                |
| The £20 plan: price, who has paid, Stripe   | `lib/price.ts`, `lib/billing.ts`, `app/billing/`                                          |
| Grant sources and applications              | `lib/grants/`                                                                             |
| Business profile                            | `app/profile/`, scored by `lib/setup-flow.ts`                                             |
| Tender response (questions, answers, DOCX)  | `app/opportunities/[id]/rfp/`, `lib/export-response-docx.ts`                              |
| Jobs a firm adds itself                     | `lib/own-jobs.ts`, `app/pipeline/add/`, `app/api/own-jobs/`                               |
| Quote and safety plan for one job           | `lib/quote.ts`, `lib/safety-plan.ts`, `lib/job-paperwork.ts`                              |
| A buyer's own form, uploaded                | `app/responses/`, `app/api/rfp/`, `lib/responses/drafts.ts`                               |
| Supplier lists: checklist, policies, pack   | `app/supplier-lists/`, `lib/supplier-pack/`                                               |
| Past jobs, their photos and project sheets  | `app/supplier-lists/Jobs.tsx`, `lib/job-photos.ts`, `lib/supplier-pack/project-sheets.ts` |
| Finished answers offered on other bids      | `lib/past-answers.ts`                                                                     |
| Buyers' sites: which one, how to sign up    | `lib/buyer-sites.ts`, `components/BuyerSiteHelp.tsx`                                      |
| Files the firm adds: ZIPs and big files     | `lib/upload-tender-file.ts`, `lib/tender-docs.ts`                                         |
| Look of every Word file, and branding       | `lib/docx-kit.ts`, `lib/brand.ts`                                                         |
| Must-haves: does the firm fall short        | `lib/must-haves.ts`                                                                       |
| Site visits, question deadlines, calendar   | `lib/bid-dates.ts`, `lib/calendar.ts`                                                     |
| Sharing a bid: who writes, who signs off    | `lib/bid-team.ts`, `lib/bid-team-store.ts`, `app/opportunities/[id]/rfp/TeamShare.tsx`    |
| After the bid: won, lost and why            | `lib/bid-results.ts`, `app/opportunities/[id]/BidOutcome.tsx`                             |
| Buildings given repair money                | `lib/repair-grants/`, shown on `/local-buyers`. See `docs/SOURCE_CATALOG.md`              |
| Jobs customers post, and roofers' prices    | `lib/posted-jobs.ts`, `lib/posted-jobs-store.ts`, `app/(public)/post-a-job/`, `my-job/`   |
| Drafting answers from evidence              | `lib/retrieval.ts`, `lib/generation.ts`                                                   |
| AI model names                              | `lib/openai.ts`                                                                           |
| AI spending limits and costs                | `lib/ai-usage.ts`, `ai_usage` table, shown on `/admin`                                    |
| Prompt caching                              | `lib/ai-cache.ts`                                                                         |
| Signing in, guests, accounts                | `lib/session.ts`, `lib/sign-in.ts`, `lib/guest.ts`, `app/login/`, `app/account/`          |
| Database                                    | `supabase/migrations/`, applied on merge                                                  |

### Rules that aren't obvious from the code

- Every call to OpenAI goes through `aiFetch` (`lib/ai-status.ts`), which holds it to the
  spending limits, records its cost and sets up caching. A new AI feature needs nothing
  more, unless its prompt is long and sent again within half an hour. Then put what stays
  the same first and `CACHE_TO_HERE` after it.
- Never sign in to a buyer's site for a firm, share one login between firms, or store a
  password. It breaks the sites' terms. The firm downloads the files and adds them.
- The main menu is only the roofing journey. A page for anything else goes in
  `NAV_EXTRA_GROUPS`. `/opportunities` lists roofing tenders and `/all-tenders`
  lists every trade; both use `components/TenderBrowser.tsx`.
- The roofer's menu has five items: Home, Find work, My bids, My business and
  Supplier lists. Add to one of those pages, as a tab or a closed section, before
  adding a sixth. Related pages share tabs through `components/PageTabs.tsx`.
- Every list of jobs asks `lib/firm-jobs.ts` what suits the firm: Find work, Best
  for you, Home and the morning email. "All open jobs" marks the ones that don't
  suit; the others leave them out. A job is only ruled out when its notice makes it
  plain. The kinds of roof a firm picks are stored with its services.
- The rules pick the jobs that could suit a firm, then the AI reads those for the work,
  the distance and the size (`lib/job-fit.ts`). `scoreOpportunity` turns its answers into
  points, so the AI never gives a score and can't bring back a job the rules left out.
  What a notice says a firm must have is compared by `lib/must-haves.ts`, not the AI.
- The AI's answers are kept in `job_fits` and only asked for again when the job or the
  firm's details change. With no answer, the rules rank alone. Home shows what it has and
  asks for the rest from the browser (`app/ReadJobs.tsx`), not with `after`, which can't
  tell whose allowance to use. After changing the instructions, change `VERSION` in
  `lib/job-fit.ts`.
- Church and listed building work is only added for firms that pick it.
- Write for a roofer. No "RFP", "knowledge base", "compliance matrix" or "pipeline"
  on their pages. Bid stages are worded in `lib/bid-stages.ts` and how well a job
  suits a firm in `lib/fit-labels.ts`; don't show percentage scores.
- Ask one thing at a time. A new firm fills in My business in four steps, and the
  buyer's questions are a list that opens one question at a time.
- No text under 13px, body text is 16px, and buttons are at least 44px high on
  phones. Use the shared `.btn` size rather than setting one on the page.
- On phones the menu is the bar at the foot (`components/PhoneTabBar.tsx`): the
  first four menu items, then More.
- The product's name is in `lib/product.ts`.
- Getting a buyer's questions puts the tender on My bids (`markBidStarted`). It
  never moves a bid backwards. Taking one off moves its row to `removed_bids`, and
  adding the tender again brings it back as it was.
- A job a firm adds itself is a row in `opportunities` with `added_by_org_id` set,
  and is private to that firm. Read one tender with `getOpportunity`, which checks.
  Any other query on that table must filter `added_by_org_id is null`, or use
  `visibleTo(orgId)`. `tests/own-jobs.test.ts` fails if one doesn't.
- A customer can post a job at `/post-a-job` with no account. The secret in their
  `/my-job/` link is the way back, and only its hash is stored. An operator reads each
  job at `/posted-jobs` before roofers see it. Operators are the accounts listed in the
  `admin_users` table, added by hand, and they need a phone code. `ADMIN_EMAILS` only says who gets source warnings.
- A posted job that is approved gets a row in `opportunities` with the same id, which
  every firm can read. Never put the customer's name, address, full postcode or contact
  details in it. They stay in `posted_jobs`, and one firm sees them once the customer
  shares them. `notice_type` on that row is the kind of customer.
- Posting is free for customers and seeing jobs is free for roofers. Replying needs an
  account with a firm's name, and calls `requirePlan`.
- Prices for schools and public bodies stay hidden from them until the deadline.
  Schools [must not open bids early](https://www.gov.uk/guidance/buying-procedures-and-procurement-law-for-schools/buying-high-value-things-under-the-eu-procurement-threshold).
  Once they have seen a price, they can't give roofers another week.
- A job approved after its date for prices gets a week from that day.
- Nothing about a roofer is checked, so never call one vetted or approved.
- Nothing emails the customer or the roofer about a posted job yet. Both look at the site.
- A quote and a safety plan are typed or ticked by the firm, with no AI and nothing
  ticked in advance. Never reuse or rename a statement's id. `docs/JOB_PAPERWORK.md`
  has the sources, and why the firm must say if the customer is a homeowner.
- Answers draw only on the firm's own documents. `hybrid_search_chunks` leaves out
  documents with no owner when it is given an `org_id`.
- Stripe is the record of who has paid. We store only the customer id and ask
  Stripe each time, so there is no webhook. A new download route must call
  `requirePlan`.
- Signing up turns a guest's account into the new one, so their work comes along.
- Read `docs/SIGN_IN.md` before touching sign-in, guests, admins or `middleware.ts`.
  Get the signed-in person from `getAuthUser`, which says nobody until they have given
  every proof they owe, and tell guests with `isGuest`, never from `user_metadata`.
- The database answers only to the service role. A new table needs row security on and
  no grants to `anon` or `authenticated`. The browser never queries it.
- API routes use the service role, which bypasses row-level security. Every query
  on business data must filter by `getRequestOrgId()`.
- Merging to `main` also runs new migrations on the live database. Read
  `docs/DATABASE_CHANGES.md` before adding one.
- The firm's profile is a source for every tender answer (`lib/profile-facts.ts`),
  unless the bid is for a client. The AI never states a price, makes a promise or
  signs anything: the firm does. It marks what it doesn't know as `[ADD: …]`, and
  an answer with one of those can't be approved.
- Each `[ADD: …]` gets its own box on the answer card (`lib/answer-gaps.ts`), so its words
  have to make sense on their own.
- A requirement that only asks the firm to have something is answered from the must-haves
  (`lib/must-haves-store.ts`), and taken back if the firm says it doesn't have it. It never
  touches words the firm wrote.
- `opportunities.local_only` is where a firm has to be based to bid. Empty means the notice
  was read and anyone can, and null that it hasn't been read (`lib/procurement/fill-in.ts`).
- Every AI feature uses `CHAT_MODEL` in `lib/openai.ts`. When changing it, run a
  real tender through it and read the answers. OpenAI switches `gpt-4o-mini` off
  on 14 January 2027, so don't go back to it.
- Use the one OpenAI client in `lib/openai.ts`. It notices when OpenAI refuses us for
  credit, a spending limit or the key, which only a person can fix
  (`lib/ai-stopped.ts`). In a `catch`, answer with `aiErrorResponse` or `aiErrorText`,
  never the error's own words. Admins see a notice on every page while it lasts, and get
  one email if email is connected. The source reader asks the AI one tiny question each
  run, so a stoppage shows and clears without waiting for a roofer.
- Scores for a firm's answers come only from the AI. One it leaves out says "Not scored".
  It reads whole answers, and marks down a claim that My business contradicts.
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
- A photo of a past job is a file in the private `job-photos` bucket, in a folder named
  by the firm's id, and only the server reads it. The browser shrinks it first, which
  also drops where it was taken. Which job it is on is kept in `past_jobs`.
- Once a firm picks past jobs for a bid (`bid_pipeline.shown_jobs`), its drafts mention
  only those. The Word file gets a page for each, with the contact the firm typed.
- Vercel won't send a file over 4.5 MB, so `photosFor` stops adding photos before that.
  Every job gets one before any gets a second.
- Finished answers are read from the firm's other bids, not copied, so editing one there
  changes what is offered. Bids for clients are left out both ways. A draft may use what
  an old answer says about the firm, never that job's dates, sizes or promises: after
  changing `pastAnswerChunk`, draft a real question and check.
- A manufacturer approval meets a must-have only when the tender names that manufacturer
  and the approval hasn't run out.
- A firm's logo and colour go on its pack and its tender responses, but not on a
  bid it writes for a client.
- "Download to send" is the Word file for the buyer. Notes, counts, sources and
  labels go in the working copy only. A form the firm uploaded follows the same
  rule, and can't be sent while an answer still has an `[ADD: …]`. What it would leave
  out is worked out in `lib/send-check.ts` and shown above the button: scored questions
  aren't must-haves, so the must-have count alone doesn't say a bid is finished.
- Sharing a bid only shows for firms of two or more: `getBidTeam` is null for one
  person. Giving someone a question tells the others who has it and stops nobody else
  answering it. Nothing is emailed: Home and My bids say what each person has to do.
- Signing off is optional for each bid (`bid_pipeline.checked_by`). When it's on, the
  document to send waits for every finished answer to be signed off. A database trigger
  takes the sign-off away when the words change. If the person checking leaves the
  firm, the bid goes back to needing nobody. Forms uploaded on `/responses` have none
  of this.
- Accounts have no name, so colleagues are called what their email address suggests.
- What someone types into an answer is kept in their browser until they save, cancel or
  sign out (`lib/unsaved-answers.ts`).
- An answer over the buyer's limit can be marked as done only by a person who has been
  told. Page limits are an estimate, so it isn't refused.
- A buyer's limit is words, characters or pages (`lib/answer-limits.ts`), and the
  weighting is kept as the buyer wrote it. Limits and scores often sit in another
  file, so those passages are passed along when the questions are pulled out. The model
  sometimes makes items from them, which `isFromRules` drops.
- Drafts read the buyer's own documents (`lib/tender-context.ts`) for facts about
  the job. They are never evidence about the firm and are never cited.
- Saving an answer sends the `updated_at` it was opened with. If a colleague saved
  first, the route returns 409 with their version and the person chooses.
- The AI reads what a tender says a firm must have; `lib/must-haves.ts` compares it
  with My business. Say "falls short" only when the firm's own figures or its own
  answer show it. Anything unknown is for the firm to check. A tender nobody has
  read shows nothing, never "you meet everything".
- The bid deadline is `opportunities.deadline_at`. Every other date is in
  `bid_dates`, private to the firm, as a UK calendar day. Reading a tender again
  never changes a date the firm edited, ticked off or took off.
- A date read from a tender is kept only if the buyer's words quoted with it hold
  that day of the month.
- A won job's dates are in `bid_dates` too, as `JOB_DATE_KINDS`. The firm types them
  from its contract: never fill one in from a tender without it checking. The job
  stays under "Jobs you've won" until its last date has gone, or until money held
  back is ticked as paid.
- What a buyer must tell a firm that lost (`feedbackRights`): scores and reasons on
  contracts covered by the
  [Procurement Act 2023](https://www.gov.uk/government/publications/procurement-act-2023-guidance-documents-procure-phase/guidance-assessment-summaries-html),
  and in Scotland reasons on request, within 30 days on
  [regulated contracts](https://www.legislation.gov.uk/asp/2014/12/section/33). Smaller
  contracts have no such rule, so don't tell a firm it has a right to it.
- The calendar file is free. It's a reminder, not a response, so it doesn't call
  `requirePlan`.
- Read every sheet of a workbook. Buyers put the questions on the second or third.
- A firm's documents stay until it removes them. Never delete them on a timer.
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
- `win_fee_agreements` and `win_fee_payments` are left over from the 3% fee, which was
  never switched on. Nothing uses them.
- Text users see is plain English for people who don't write bids for a living.

### Older documents

`HANDOVER.md`, `docs/market-wedge-strategy-v3/` and
`docs/claude-code-bid-intelligence/` describe an earlier direction (bid agencies
serving IT and cyber suppliers). They are useful for why the code is the way it
is, not for what to build next.
