# Source catalogue

How tender notices get into the database and stay current. The measurements were
taken on 22 December 2026.

## What comes in

| Source                    | How it is read                                           | New notices                                    | Checked            |
| ------------------------- | -------------------------------------------------------- | ---------------------------------------------- | ------------------ |
| Find a Tender             | API                                                      | about 510 a working day                        | Hourly             |
| Contracts Finder          | API                                                      | about 135 a working day                        | Hourly             |
| Public Contracts Scotland | API, a whole month at a time                             | about 25 a working day                         | Every 6 hours      |
| Sell2Wales                | API, a whole month at a time                             | not measured: the API was returning errors     | Every 6 hours      |
| ProContract               | Public web pages                                         | about 11 a day, 600 open                       | Daily              |
| Grant sources             | See `lib/grants/connectors/`                             | not measured                                   | Daily              |
| Supplier lists            | From the notices above, and buyers' own pages. See below |                                                | Hourly, and weekly |
| Repair grants             | Funders' own files. See below                            | about 40 roofs a year, and 114 schools in 2026 | Weekly             |
| Other portals             | By hand, `manual_sources` table                          |                                                | Every 30 days      |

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
   third in a row. A source that still sends some notices never waits longer than
   its usual schedule.

Each connector has a `parserVersion`. Raise it when a change to how notices are read
matters for tenders already stored: the last 90 days are then read again. For Find a
Tender that takes several hours. New notices are always read first, and the old ones
get whatever time is left in each run (`reread_from`, `reread_to` and `reread_cursor`
on `sources`). It gives up after three days if a source keeps failing.

Public Contracts Scotland and Sell2Wales number a notice by its place in the day's
list, so `withSteadyIds` keeps only the notice's own reference. Without it, every
notice is stored again whenever another is published.

## Coming up, and who buys near you

`/local-buyers` groups the last year's roofing awards by buyer (`lib/buyers-near.ts`).
`lib/procurement/normalizers/award.ts` reads the winner, price, dates and how the firm
was found. The archive leaves out named contacts, so the page sends people to the
buyer's notice for one.

Above that, "Coming up" (`lib/coming-up.ts`) lists:

- early notices (stage `planning`) until the job is advertised, its start date passes or
  it goes quiet. `expected_at` is when the buyer said it would open.
- contracts for ongoing work that end within a year. A single roof is left out: its end
  date is often a year after the work, when the time for putting faults right is up.

Older Find a Tender notices were stored without these details.
`lib/procurement/fill-in.ts` reads the roofing ones again, up to 40 in each run, and
marks each with `details_read_at`. It does the same for open jobs in every trade that
have no last day or no value: when firms apply first and price later, the last day is
in `expressionOfInterestDeadline`, and some buyers only give the value with VAT, which
we then show as it is. Contracts Finder and Scottish awards older than 90
days are not filled in.

**Wider programmes** (`namesRoofing` in `lib/coming-up.ts`): announced building and
repair programmes that name roofing in the description, marked "Roofing is one part".
They drop off once a tender or award shares their ocid.

**Builders who just won work** (`lib/builders.ts`): firms that alone won a building
contract worth £250,000 to £50 million in the last 90 days, where the title or the
start of the description is about a whole building. It goes by words, so a few won't
need a roofer, and the page says "may".

**Councils' own registers** (`lib/contract-registers.ts`) give end dates that notices
leave out. They are copied by hand. Islington publishes one each quarter: read the
newest, then update its contracts, link and `readOn`. Contracts drop off when they
end. On 2026-12-27 Greenwich's, Bromley's and the first page of Lambeth's gave no
roofing contract with a clear end date to add.

**How to get asked** (`lib/how-to-get-invited.ts`): what London buyers say on their
own sites about how they pick firms. Read the linked pages again now and then.

## Buildings given repair money

"Given repair money" on `/local-buyers` lists buildings with a grant for work that
includes the roof. `lib/repair-grants/` looks at two lists once a week, on the same
timer, and reads one again only when the file's address changes. Both are under the
Open Government Licence, which asks for the line of credit on the page.

| List                                                        | New edition                | Shown for                 |
| ----------------------------------------------------------- | -------------------------- | ------------------------- |
| National Lottery Heritage Fund, all grants since 2013       | Every quarter              | 12 months after the award |
| Condition Improvement Fund, schools and colleges in England | May, and appeals in summer | 4 months                  |

Schools are shown for less time because they must usually finish by the next March, so
most have a roofer by the autumn. How long to show each is our judgement
(`FRESH_DAYS`). The lists give no contact, and the school list gives no amounts.

Left out, checked on 24 December 2026:

- **Historic England's Places of Worship Renewal Fund list.** Its website terms don't
  allow copying without written consent, so the page links to it. Don't store it.
- **National Churches Trust.** Free to reuse, but its newest award is from November 2024.
- **Historic Environment Scotland.** Free to reuse, but it comes out once a year.

## How supplier lists stay current

The rows of `manual_sources` with the kind `supplier-list` are looked after in two
ways, both from the same timer.

**From official notices** (`lib/catalog/list-notices.ts`), on every new notice from
Find a Tender and Public Contracts Scotland:

- A notice that sets up a dynamic market, a dynamic purchasing system or an approved
  list, is for building work, and names roofing or a roofing code becomes a new row
  with `found_automatically` set. The page says nobody has read it yet. To adopt
  one, read it, fill in the rules, and set `found_automatically` to false and
  `checked_on` to the day.
- `notice_keys` holds what a list is known by: its ocid, and its title and buyer, so
  the copy on another site isn't added twice. **Fill it in when you add a list by
  hand**, or the site may add the same list again.
- When the buyer ends a list, it closes. A new end date is copied over. A change we
  can't read sets `page_changed_on`.
- A closed list that asks for firms again gets `reopened_on`, `round_closes_on` and
  `round_url`. New rounds are ordinary tender notices with a new ocid, so
  `reopen_watch` holds what to look for: words in the title, then words in the
  buyer's name, such as `roof|barcud`. **Fill it in when you add a closed list.** The
  list shows as open until the round's last day, then goes back to closed by itself.
  Home shows it to firms that work there, until they mark it as applied. Nobody is
  emailed.
- Contracts Finder isn't used to find lists, because its lists are nearly all copies.
  A list that is only there won't be found.

**From the buyer's page** (`lib/catalog/list-pages.ts`), once a week, three pages a
run. It keeps a fingerprint of the lines about joining. If they differ on two looks a
day apart, or the page has gone, it sets `page_changed_on`. It never changes what we
say about the list. It keeps to robots.txt and leaves alone sites that refuse
robots or are shared by many buyers.

A closed list whose page changed shows under "May be open again" on Supplier lists.
`page_changed_on` later than `checked_on` shows a warning on the page, and puts the
list under "Due a check by hand" on the sources page. Reading it again and setting
`checked_on` clears both. A list with neither a notice nor a readable page is due a
check every 30 days, as before.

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
- Contracts Finder also leaves the next link out part way, when one notice it can't
  show makes a page short. Its connector carries on until a page is empty.
- Find a Tender numbers notices in sequence, so a gap in the numbers is a quick way
  to check nothing was missed.
- Public Contracts Scotland is read for types 101 to 104 only. The other types are
  larger contracts: all 87 tenders of that kind from November 2026 were also on Find
  a Tender. Notices other than tenders weren't compared.
