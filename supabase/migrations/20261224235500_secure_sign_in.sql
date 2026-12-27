-- Recovery codes, and the database closed to everything but the server.

-- One code for each account, stored as a hash. It's deleted when it's used.
create table if not exists account_recovery (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  code_hash  text not null,
  created_at timestamptz not null default now()
);
create index if not exists account_recovery_email_idx on account_recovery (email);
alter table account_recovery enable row level security;

-- The site reads and writes only through the server, with the service role. Until
-- now anyone with a session, guests included, could also call the database direct.
-- Row security limited what they reached, but some tables let everyone in, such as
-- rate_limits and integration_settings.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- The same for our functions. The ones that come with extensions are left alone.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f'
       and pg_get_userbyid(p.proowner) = 'postgres'
       and not exists (
         select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e'
       )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

drop policy if exists "auth_all_rate_limits" on rate_limits;
drop policy if exists "auth_all_routing_config" on routing_config;
drop policy if exists "auth_all_integration_settings" on integration_settings;
-- Let anyone add themselves to any firm whose id they knew.
drop policy if exists "memberships_insert" on org_memberships;
