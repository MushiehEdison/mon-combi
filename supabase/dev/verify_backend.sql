-- Read-only backend verification. Run in Supabase SQL Editor.
with cron_jobs as (
  select cron_row.job_name, cron_row.schedule
  from xmltable(
    '/table/row'
    passing case
      when to_regclass('cron.job') is null then '<table/>'::xml
      else query_to_xml('select jobname as job_name, schedule from cron.job', false, true, '')
    end
    columns job_name text path 'job_name', schedule text path 'schedule'
  ) as cron_row
), checks as (
  select
    'EXTENSION'::text as category,
    required.name as item,
    case when installed.extname is not null then 'OK' else 'PROBLÈME' end as status,
    coalesce(installed.extversion, 'absente') as details
  from (values ('postgis'), ('pg_cron'), ('pg_net')) as required(name)
  left join pg_catalog.pg_extension installed on installed.extname = required.name

  union all

  select
    'CRON'::text,
    expected.name,
    case when job.jobid is not null and job.schedule = expected.schedule then 'OK' else 'PROBLÈME' end,
    coalesce(job.schedule, 'absent') || ' (attendu ' || expected.schedule || ')'
  from (values
    ('mon-combi-cancel-unfilled-trips', '0 * * * *'),
    ('purge-driver-locations-24h', '15 * * * *'),
    ('expire-pending-payments-15m', '* * * * *')
  ) as expected(name, schedule)
  left join cron_jobs job on job.job_name = expected.name

  union all

  select
    'STORAGE'::text,
    bucket.id,
    'OK',
    case when bucket.public then 'public' else 'privé' end
  from storage.buckets bucket

  union all

  select
    'POLITIQUE STORAGE'::text,
    policy.policyname,
    'OK',
    policy.cmd || ' / ' || array_to_string(policy.roles, ',')
  from pg_catalog.pg_policies policy
  where policy.schemaname = 'storage' and policy.tablename = 'objects'

  union all

  select
    'POLITIQUE STORAGE'::text,
    'storage.objects',
    'PROBLÈME',
    'Aucune politique déclarée'
  where not exists (
    select 1 from pg_catalog.pg_policies policy
    where policy.schemaname = 'storage' and policy.tablename = 'objects'
  )

  union all

  select
    'RLS'::text,
    format('%I.%I', table_info.schemaname, table_info.tablename),
    case when table_info.rowsecurity then 'OK' else 'PROBLÈME' end,
    case when table_info.rowsecurity then 'activé' else 'désactivé' end
  from pg_catalog.pg_tables table_info
  where table_info.schemaname = 'public'

  union all

  select
    'SECURITY DEFINER'::text,
    format('%I.%I(%s)', namespace.nspname, proc.proname, pg_catalog.pg_get_function_identity_arguments(proc.oid)),
    case when exists (
      select 1 from unnest(coalesce(proc.proconfig, array[]::text[])) setting
      where setting like 'search_path=%'
    ) then 'OK' else 'PROBLÈME' end,
    coalesce(array_to_string(proc.proconfig, ', '), 'search_path non fixé')
  from pg_catalog.pg_proc proc
  join pg_catalog.pg_namespace namespace on namespace.oid = proc.pronamespace
  where namespace.nspname in ('public', 'private') and proc.prosecdef

  union all

  select
    'TABLE SANS POLITIQUE'::text,
    format('%I.%I', table_info.schemaname, table_info.tablename),
    'PROBLÈME',
    'Aucune politique RLS'
  from pg_catalog.pg_tables table_info
  where table_info.schemaname = 'public'
    and not exists (
      select 1 from pg_catalog.pg_policies policy
      where policy.schemaname = table_info.schemaname
        and policy.tablename = table_info.tablename
    )

  union all

  select
    'CONFIG'::text,
    expected.key,
    case when actual.key is not null then 'OK' else 'PROBLÈME' end,
    case when actual.key is not null then actual.value::text else 'clé absente' end
  from (values
    ('price_per_seat_pro'),
    ('partage_price_min'),
    ('partage_price_max'),
    ('commission_rate'),
    ('min_seats_pro'),
    ('cancel_hours_before'),
    ('whatsapp_number'),
    ('currency'),
    ('payment_manual_mtn_number'),
    ('payment_manual_orange_number'),
    ('min_app_version'),
    ('latest_app_version'),
    ('apk_download_url'),
    ('maintenance_message')
  ) as expected(key)
  left join public.config actual on actual.key = expected.key
)
select category, item, status, details
from checks
order by
  case status when 'PROBLÈME' then 0 else 1 end,
  category,
  item;
