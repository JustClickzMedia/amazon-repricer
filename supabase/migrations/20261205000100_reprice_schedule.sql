-- Scheduled repricing (D-017). pg_cron calls the API's POST /jobs/reprice every
-- 15 minutes through pg_net. The endpoint is plain HTTP, so any other scheduler
-- can replace this (portability). The URL and bearer token are read from
-- Supabase Vault at call time, never stored in code or in this migration:
--   select vault.create_secret('https://<api-host>/jobs/reprice', 'reprice_job_url');
--   select vault.create_secret('<same value as CRON_SECRET on the API>', 'cron_secret');
-- Until both secrets exist the scheduled call does nothing.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function private.trigger_reprice_job()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'reprice_job_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null or v_url !~ '^https://' then
    return null; -- not configured yet (or not HTTPS): do nothing
  end if;
  return net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 120000
  );
end;
$$;

revoke all on function private.trigger_reprice_job() from public, anon, authenticated;

-- Replace any earlier schedule with the same name, then schedule every 15 minutes.
select cron.unschedule(jobid) from cron.job where jobname = 'reprice-every-15-min';
select cron.schedule('reprice-every-15-min', '*/15 * * * *', 'select private.trigger_reprice_job()');
