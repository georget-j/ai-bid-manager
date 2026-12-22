-- 073: ProContract as a tender source (additive, idempotent).
--
-- Adding this row is what turns the ProContract sync on. The list only holds open
-- tenders, so the first sync reaches back 90 days and picks up the ones still open.
-- There is no history to sweep, so the backfill is marked complete.

insert into sources
  (name, display_name, type, base_url, enabled, last_successful_sync_at, backfill_complete)
values
  ('procontract', 'ProContract', 'Web pages', 'https://procontract.due-north.com',
   true, now() - interval '90 days', true)
on conflict (name) do nothing;
