create table if not exists public.data_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  status text not null default 'requested'
    check (status in ('requested', 'in_progress', 'completed', 'rejected')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz
);

create unique index if not exists data_deletion_requests_one_open_per_user
  on public.data_deletion_requests(user_id)
  where status in ('requested', 'in_progress');

alter table public.data_deletion_requests enable row level security;
revoke all on public.data_deletion_requests from public, anon, authenticated;
grant select on public.data_deletion_requests to authenticated;
grant insert (user_id) on public.data_deletion_requests to authenticated;

create policy data_deletion_requests_owner_insert
  on public.data_deletion_requests for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy data_deletion_requests_owner_or_admin_read
  on public.data_deletion_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists trips_insert_driver_admin on public.trips;
drop policy if exists trips_update_driver_admin on public.trips;
revoke insert, update, delete on public.trips from authenticated;

create or replace function private.enforce_request_creation_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recent_request_count integer;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.passenger_id is distinct from auth.uid() then
    raise exception 'Une demande ne peut être créée que pour votre compte.'
      using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.passenger_id::text, 0)
  );
  select count(*) into recent_request_count
  from public.requests
  where passenger_id = new.passenger_id
    and created_at >= pg_catalog.now() - interval '15 minutes';

  if recent_request_count >= 5 then
    raise exception 'Vous avez créé trop de demandes. Réessayez dans quelques minutes.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_request_creation_limit() from public, anon, authenticated;

drop trigger if exists requests_creation_rate_limit on public.requests;
create trigger requests_creation_rate_limit
  before insert on public.requests
  for each row execute function private.enforce_request_creation_limit();

create index if not exists requests_passenger_created_at_idx
  on public.requests(passenger_id, created_at desc);
