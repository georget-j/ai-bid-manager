-- The newest migration this database has (additive, safe to run twice).
--
-- scripts/wait-for-database.mjs asks for it before a production build, so new
-- code never goes live ahead of the tables it needs.

create or replace function latest_migration()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (select max(version) from supabase_migrations.schema_migrations);
end;
$$;

revoke execute on function latest_migration() from public, anon, authenticated;
grant execute on function latest_migration() to service_role;
