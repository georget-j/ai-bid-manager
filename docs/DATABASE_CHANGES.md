# Database changes

Merging to `main` changes the live database as well as the site. Nobody pastes
scripts into Supabase.

1. A change is a new file in `supabase/migrations/`.
2. On a pull request, CI runs every migration on an empty database, then runs the
   newer ones a second time.
3. On merge, Supabase's GitHub integration applies the new files to the live database.
4. On the same merge, Vercel's build waits for the database to have the newest file
   (`scripts/wait-for-database.mjs`). After 10 minutes without it, the build fails and
   the current site stays up.

## Writing one

- Name it `YYYYMMDDHHMMSS_what_it_does.sql`, with a time later than every file on
  `main`. Supabase refuses a file that sorts before one it has already run. If another
  pull request merges first with a later time, rename yours.
- Make it additive and safe to run twice. The current site keeps using the database
  until the new one is up.
- Never edit, rename or delete a file that is on `main`. Add another.
- Say in the pull request that it changes the database, and how.

## Don't change the live database another way

Supabase keeps a list of the files it has run, and stops if that list has one the
repository lacks. The Supabase connector's `apply_migration` adds to that list, so
don't use it on the live project. The SQL editor doesn't, but what it changes is then
missing from the repository.

## Settings

In Supabase, Project Settings, Integrations, GitHub: this repository, working directory
`.`, production branch `main`, **Deploy to production** on, **Automatic branching** off
(it creates a paid database for each pull request).

## If a run fails

The site stays as it was, and Supabase shows the error. A file that failed isn't recorded
as run, so it's the one kind that may be edited after it is on `main`. Fix it in a new pull
request, and ignore the CI name check there, which will complain about the edit.

## Why the numbering changes

Files up to `073` were numbered by hand. The live database had its own `072` and `073`
that weren't in the repository, so on 23 December 2026 those two were added from its
records and four files were renamed to match it:

| Was                          | Now                                       |
| ---------------------------- | ----------------------------------------- |
| `072_win_fee_agreements`     | `20261222170000_win_fee_agreements`       |
| `073_procontract_source`     | `20261222163205_procontract_source`       |
| `074_org_tender_documents`   | `20261222170100_org_tender_documents`     |
| `080_source_catalog`         | `20261222163440_source_catalog`           |
