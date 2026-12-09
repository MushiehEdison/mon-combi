-- Manual, idempotent fallback after enabling pg_cron in the Supabase dashboard.
-- Run in the SQL editor with a role allowed to manage cron jobs.
do $$
declare
  old_job record;
begin
  for old_job in
    select jobid
    from cron.job
    where jobname in (
      'mon-combi-cancel-unfilled-trips',
      'purge-driver-locations-24h',
      'expire-pending-payments-15m'
    )
  loop
    perform cron.unschedule(old_job.jobid);
  end loop;

  perform cron.schedule(
    'mon-combi-cancel-unfilled-trips',
    '0 * * * *',
    'select public.cancel_unfilled_trips();'
  );
  perform cron.schedule(
    'purge-driver-locations-24h',
    '15 * * * *',
    'select public.purge_old_driver_locations();'
  );
  perform cron.schedule(
    'expire-pending-payments-15m',
    '* * * * *',
    'select public.expire_pending_payments();'
  );
end;
$$;
