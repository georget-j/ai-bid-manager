-- For "Track jobs after the bid": key dates on a job the firm has won, and what it
-- learned from one it lost. Additive, safe to run twice.

-- Four more kinds of date: the start, the finish, the end of the defects period,
-- and the day money held back is due.
alter table bid_dates drop constraint if exists bid_dates_kind_check;
alter table bid_dates add constraint bid_dates_kind_check
  check (kind in ('site_visit', 'site_visit_booking', 'questions', 'other',
                  'start', 'finish', 'defects_end', 'retention'));

-- How much is due, in pounds. Only on money held back.
alter table bid_dates
  add column if not exists amount numeric(12, 2);

-- Why the firm lost, the scores and prices, and what the buyer said. The fields
-- are in lib/bid-results.ts.
alter table bid_pipeline
  add column if not exists result jsonb;
