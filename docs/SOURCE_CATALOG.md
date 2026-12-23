# Source catalogue

How tender notices get into the database and stay current. The measurements were
taken on 22 December 2026.

## What comes in

| Source | How it is read | New notices | Checked |
| --- | --- | --- | --- |
| Find a Tender | API | about 510 a working day | Hourly |
| Contracts Finder | API | about 135 a working day | Hourly |
| Public Contracts Scotland | API, a whole month at a time | about 25 a working day | Every 6 hours |
| Sell2Wales | API, a whole month at a time | not measured: the API was returning errors | Every 6 hours |
| ProContract | Public web pages | about 11 a day, 600 open | Daily |
| Grant sources | See `lib/grants/connectors/` | not measured | Daily |
| Supplier lists and other portals | By hand, `manual_sources` table | | Every 30 days |

About three quarters of the tender notices are awards, not work to bid for.

## How a check works

1. A timer calls `/api/cron/sync-sources`. It claims the sources whose
   `next_due_at` has passed and leases them, so two calls never read one source.
2. Each source is read from six hours before the point it is complete up to. A
   notice whose hash is already in `raw_notices` is skipped.
3. The originals go to the private `source-archive` bucket, compressed and without
   named contacts. The fields the app uses go in `opportunities`.
4. `link_notice_versions` points older notices at the newest one for that tender.
   `markDuplicates` points copies at the preferred source.
5. `last_successful_sync_at` moves only when the whole window has been read. If the
   site asks us to slow down, the place is kept for the next call. A failure is
   retried after 30 minutes, doubling to 12 hours, and admins are emailed at the
   third in a row.

Each connector has a `parserVersion`. Raise it when a change to how notices are read
matters for tenders already stored: the next check then reads the last 90 days
again. For Find a Tender that takes most of a day, and new tenders can arrive late
while it runs.

Every run is a row in `source_runs`. The sources page shows the current state.

## Turning it on

1. Merge. The migrations run by themselves (`docs/DATABASE_CHANGES.md`).
2. Vercel deploys. The daily timer in `vercel.json` now works.
3. For hourly checks, run `docs/source-schedule.sql` in Supabase with your values.
   Vercel's free plan refuses timers that run more than once a day.

## Space

A stored notice takes 1.8 to 2.7 KB with its indexes, plus 0.6 KB for a hash that is
kept for 30 days. At about 165,000 notices a year that is 290 to 440 MB a year. The
archive adds about 140 MB a year of file storage.

## Reading the feeds safely

- Contracts Finder ignores parameters it doesn't recognise. It takes
  `publishedFrom` and `publishedTo`. The older `postedFrom` returned everything.
- Both national APIs return 429 after roughly a dozen quick requests.
- The last page of a walk has no next link. A 4xx is never the end of the data.
- Find a Tender numbers notices in sequence, so a gap in the numbers is a quick way
  to check nothing was missed.
- Public Contracts Scotland is read for types 101 to 104 only. The other types are
  larger contracts: all 87 tenders of that kind from November 2026 were also on Find
  a Tender. Notices other than tenders weren't compared.
