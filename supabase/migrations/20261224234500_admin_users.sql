-- Who runs the site: they check posted jobs and manage the tender sources.
-- Listed by account, not by email address, because signing up doesn't prove that
-- an address is yours. People are added by hand and never in this file, because
-- the repository is public.
create table if not exists admin_users (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

-- Only the server reads this, and nobody signed in can add themselves.
alter table admin_users enable row level security;
revoke all on admin_users from anon, authenticated;
