-- Read due sources every 30 minutes, from Supabase.
--
-- Vercel's free plan only allows daily timers, so the frequent one lives here. The
-- daily one in vercel.json stays as a fallback. Run this once in the SQL editor
-- after the source_catalog migration, with your own values in the first two lines. Don't save the
-- filled-in version anywhere.

select vault.create_secret('https://YOUR-SITE.vercel.app', 'app_url');
select vault.create_secret('YOUR_CRON_SECRET', 'cron_secret');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'sync-due-sources',
  '*/30 * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url')
           || '/api/cron/sync-sources',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 290000
  );
  $$
);

-- Check it:  select * from cron.job_run_details order by start_time desc limit 5;
--            select * from source_runs order by started_at desc limit 20;
-- Stop it:   select cron.unschedule('sync-due-sources');
