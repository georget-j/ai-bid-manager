-- Better proof on each bid: photos of past jobs, manufacturer approvals, which
-- past jobs a bid shows, and finished answers offered again. Additive, safe to run
-- twice.

-- Photos of past jobs, shrunk in the browser, one folder per firm. Only the server
-- reads or writes them, so there are no access rules for signed-in users.
insert into storage.buckets (id, name, public, file_size_limit)
values ('job-photos', 'job-photos', false, 200000)
on conflict (id) do nothing;

-- [{manufacturer, system?, expires_at?}], such as Bauder, felt roofs, 2027-06-30.
alter table organisation_profiles
  add column if not exists manufacturer_approvals jsonb not null default '[]';

-- Ids from supplier_packs.past_jobs, in the order they go in the Word file.
alter table bid_pipeline
  add column if not exists shown_jobs text[] not null default '{}';

-- False once the firm says not to suggest this answer on other bids.
alter table opportunity_questions
  add column if not exists suggest_again boolean not null default true;
