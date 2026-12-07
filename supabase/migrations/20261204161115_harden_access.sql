-- Step 4B: harden protected fields, anonymous access, and driver onboarding.
-- This migration is intentionally separate from the initial schema migration.

-- Auth creates the profile through its trusted database role. The trigger itself
-- runs as invoker rather than as a broadly privileged SECURITY DEFINER function.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.phone,
    new.email,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
grant execute on function public.handle_new_auth_user() to supabase_auth_admin;
grant insert on public.profiles to supabase_auth_admin;
create policy profiles_insert_auth_user on public.profiles for insert to supabase_auth_admin
  with check (is_admin = false and is_driver = false);

-- Users may never promote themselves (or another profile) to admin/driver by
-- editing profiles. become_driver() below is the only authenticated exception.
create or replace function public.guard_profile_admin_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_admin is distinct from old.is_admin or new.is_driver is distinct from old.is_driver then
    if current_user in ('postgres', 'service_role') then
      return new;
    end if;
    if not public.is_admin() then
      raise exception 'Only an administrator or the driver enrollment function may change protected profile flags';
    end if;
  end if;
  return new;
end;
$$;

-- Seat counts are server-owned. Admins and trusted backend roles may update them.
create or replace function public.guard_trip_seats_taken()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.seats_taken is distinct from old.seats_taken then
    if current_user in ('postgres', 'service_role') then
      return new;
    end if;
    if not public.is_admin() then
      raise exception 'Only an administrator or trusted server function may change seats_taken';
    end if;
  end if;
  return new;
end;
$$;
create trigger trips_guard_seats_taken before update on public.trips
  for each row execute function public.guard_trip_seats_taken();

-- Passengers may only change their own request to annulée, and only before any
-- payment reached a paid state. All other request fields remain immutable to them.
create or replace function public.guard_request_cancellation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;

  if old.status not in ('en_attente', 'confirmee')
     or new.status <> 'annulee'
     or (to_jsonb(new) - array['status', 'updated_at'])
        is distinct from (to_jsonb(old) - array['status', 'updated_at'])
     or exists (
       select 1 from public.payments payment
       where payment.request_id = old.id and payment.paid_at is not null
     ) then
    raise exception 'A passenger may only cancel their own unpaid request';
  end if;
  return new;
end;
$$;
create trigger requests_guard_cancellation before update on public.requests
  for each row execute function public.guard_request_cancellation();

create policy requests_cancel_own_unpaid on public.requests for update to authenticated
  using (
    passenger_id = (select auth.uid())
    and status in ('en_attente', 'confirmee')
    and not exists (
      select 1 from public.payments payment
      where payment.request_id = requests.id and payment.paid_at is not null
    )
  )
  with check (passenger_id = (select auth.uid()) and status = 'annulee');

-- Payments are immutable to passengers and drivers. RLS has no participant
-- write policy; this trigger also rejects direct authenticated write attempts.
create or replace function public.guard_payment_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;
  raise exception 'Payments may only be written by an administrator or trusted server function';
end;
$$;
create trigger payments_guard_write before insert or update on public.payments
  for each row execute function public.guard_payment_write();
revoke all on function public.guard_trip_seats_taken() from public, anon, authenticated;
revoke all on function public.guard_request_cancellation() from public, anon, authenticated;
revoke all on function public.guard_payment_write() from public, anon, authenticated;

-- The existing definer predicates use auth.uid() rather than accepting a caller
-- identity as an argument. Keep their search paths fixed and return false for anon.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_admin
  );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.get_contact(p_request_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  contact_phone text;
begin
  if caller_id is null then return null; end if;

  select other_profile.phone into contact_phone
  from public.requests r
  join public.payments payment on payment.request_id = r.id and payment.status = 'paye'
  join public.trips t on t.id = r.trip_id
  join public.profiles other_profile on other_profile.id = case
    when caller_id = r.passenger_id then t.driver_id
    when caller_id = t.driver_id then r.passenger_id
    else null
  end
  where r.id = p_request_id
    and caller_id in (r.passenger_id, t.driver_id)
  order by payment.paid_at desc nulls last
  limit 1;

  return contact_phone;
end;
$$;
revoke all on function public.get_contact(uuid) from public, anon;
grant execute on function public.get_contact(uuid) to authenticated;

create or replace function private.is_request_party(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.requests r
    left join public.trips t on t.id = r.trip_id
    where r.id = p_request_id
      and (r.passenger_id = (select auth.uid()) or t.driver_id = (select auth.uid()))
  );
$$;
revoke all on function private.is_request_party(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_request_party(uuid) to authenticated;

create or replace function private.is_paid_trip_passenger(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.requests r
    join public.payments payment on payment.request_id = r.id and payment.status = 'paye'
    where r.trip_id = p_trip_id and r.passenger_id = (select auth.uid())
  );
$$;
revoke all on function private.is_paid_trip_passenger(uuid) from public, anon;
grant execute on function private.is_paid_trip_passenger(uuid) to authenticated;

-- Caller identity is derived from auth.uid(); no caller user-id is accepted as an argument.
drop policy ratings_insert_after_completed_trip on public.ratings;
drop function private.can_rate_trip(uuid, uuid, uuid);
create function private.rateable_user_ids(p_trip_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.passenger_id
  from public.trips t
  join public.requests r on r.trip_id = t.id
  where auth.uid() is not null
    and t.id = p_trip_id
    and t.status = 'termine'
    and t.driver_id = (select auth.uid())
  union
  select t.driver_id
  from public.trips t
  join public.requests r on r.trip_id = t.id
  where auth.uid() is not null
    and t.id = p_trip_id
    and t.status = 'termine'
    and r.passenger_id = (select auth.uid());
$$;
revoke all on function private.rateable_user_ids(uuid) from public, anon;
grant execute on function private.rateable_user_ids(uuid) to authenticated;
create policy ratings_insert_after_completed_trip on public.ratings for insert to authenticated
  with check (
    from_user_id = (select auth.uid())
    and to_user_id in (select private.rateable_user_ids(trip_id))
  );

create or replace function public.open_requests_for_driver(
  p_driver_lat double precision,
  p_driver_lng double precision,
  p_radius_meters double precision
)
returns table (
  request_id uuid,
  passenger_first_name text,
  point_id uuid,
  point_name text,
  city text,
  latitude double precision,
  longitude double precision,
  destination_city text,
  seats integer,
  depart_at timestamptz,
  distance_meters double precision
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  driver_location extensions.geography;
begin
  if auth.uid() is null or not exists (
    select 1 from public.driver_profiles dp
    where dp.user_id = (select auth.uid())
      and dp.verification_status = 'valide'
      and dp.is_online
  ) then
    raise exception 'Accès réservé aux conducteurs vérifiés et en ligne';
  end if;
  if p_driver_lat is null or p_driver_lng is null or p_radius_meters is null
    or p_driver_lat not between -90 and 90
    or p_driver_lng not between -180 and 180
    or p_radius_meters <= 0 or p_radius_meters > 100000 then
    raise exception 'Position ou rayon invalide';
  end if;

  driver_location := extensions.st_setsrid(extensions.st_makepoint(p_driver_lng, p_driver_lat), 4326)::extensions.geography;
  return query
  select
    r.id,
    coalesce(nullif(split_part(passenger.full_name, ' ', 1), ''), 'Voyageur'),
    point.id,
    point.name,
    point.city,
    extensions.st_y(point.location::extensions.geometry),
    extensions.st_x(point.location::extensions.geometry),
    r.destination_city,
    r.seats,
    r.depart_at,
    extensions.st_distance(point.location, driver_location)
  from public.requests r
  join public.profiles passenger on passenger.id = r.passenger_id
  join public.pickup_points point on point.id = r.origin_point_id
  where r.status = 'en_attente'
    and r.trip_id is null
    and point.active
    and extensions.st_dwithin(point.location, driver_location, p_radius_meters)
  order by point.location operator(extensions.<->) driver_location, r.depart_at;
end;
$$;
revoke all on function public.open_requests_for_driver(double precision, double precision, double precision) from public, anon;
grant execute on function public.open_requests_for_driver(double precision, double precision, double precision) to authenticated;

-- Driver onboarding has no user-id argument: it always operates on auth.uid().
create function public.become_driver()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  driver_profile_id uuid;
begin
  if caller_id is null then
    raise exception 'Authentication is required' using errcode = '28000';
  end if;

  insert into public.driver_profiles (user_id, verification_status)
  values (caller_id, 'non_soumis')
  on conflict (user_id) do nothing;

  update public.profiles
  set is_driver = true
  where id = caller_id;
  if not found then
    raise exception 'The authenticated profile does not exist';
  end if;

  select dp.id into driver_profile_id
  from public.driver_profiles dp
  where dp.user_id = caller_id;
  return driver_profile_id;
end;
$$;
revoke all on function public.become_driver() from public, anon;
grant execute on function public.become_driver() to authenticated;

-- No anonymous access to public photo buckets. Authenticated reads remain
-- available; writes still require the first storage path segment to be owner id.
update storage.buckets
set public = false
where id in ('avatars', 'vehicle-photos');
drop policy if exists avatars_public_read on storage.objects;
drop policy if exists vehicle_photos_public_read on storage.objects;
create policy avatars_authenticated_read on storage.objects for select to authenticated using (bucket_id = 'avatars');
create policy vehicle_photos_authenticated_read on storage.objects for select to authenticated using (bucket_id = 'vehicle-photos');
