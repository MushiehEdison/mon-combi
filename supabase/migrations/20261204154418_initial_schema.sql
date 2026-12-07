-- Mon Combi initial schema. No provider credentials or live-project settings belong here.
create schema if not exists extensions;
create schema if not exists private;
create extension if not exists postgis with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
grant execute on function extensions.uuid_generate_v4() to anon, authenticated, service_role;

create type public.service_type as enum ('pro', 'partage', 'cargo');
create type public.verification_status as enum ('non_soumis', 'en_verification', 'valide', 'refuse');
create type public.doc_type as enum ('permis', 'carte_grise', 'assurance', 'visite_technique', 'piece_identite', 'photo');
create type public.trip_status as enum ('ouvert', 'confirme', 'en_cours', 'termine', 'annule');
create type public.request_status as enum ('en_attente', 'confirmee', 'payee', 'en_cours', 'terminee', 'annulee');
create type public.payment_status as enum ('en_attente', 'paye', 'echoue', 'rembourse');
create type public.payment_method as enum ('mtn_momo', 'orange_money');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  email text,
  avatar_url text,
  is_passenger boolean not null default true,
  is_driver boolean not null default false,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.driver_profiles (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  services public.service_type[] not null default '{}',
  verification_status public.verification_status not null default 'non_soumis',
  rejection_reason text,
  rating_avg numeric(3,2) not null default 0 check (rating_avg between 0 and 5),
  rating_count integer not null default 0 check (rating_count >= 0),
  is_online boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.vehicles (
  id uuid primary key default extensions.uuid_generate_v4(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  brand text not null,
  model text not null,
  color text not null,
  plate text not null,
  seats integer not null check (seats > 0),
  has_ac boolean not null default false,
  photo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vehicles_plate_nonempty check (length(trim(plate)) > 0),
  unique (id, driver_id)
);

create table public.documents (
  id uuid primary key default extensions.uuid_generate_v4(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  doc_type public.doc_type not null,
  storage_path text not null,
  status public.verification_status not null default 'non_soumis',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_storage_path_nonempty check (length(trim(storage_path)) > 0),
  constraint documents_review_fields_consistent check ((reviewed_at is null) = (reviewed_by is null))
);

create table public.pickup_points (
  id uuid primary key default extensions.uuid_generate_v4(),
  city text not null check (city in ('Douala', 'Yaoundé')),
  name text not null,
  landmark text,
  location extensions.geography(Point, 4326) not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (city, name)
);

create table public.trips (
  id uuid primary key default extensions.uuid_generate_v4(),
  driver_id uuid not null references public.profiles(id) on delete restrict,
  vehicle_id uuid not null,
  service public.service_type not null,
  origin_point_id uuid not null references public.pickup_points(id) on delete restrict,
  destination_city text not null check (destination_city in ('Douala', 'Yaoundé')),
  depart_at timestamptz not null,
  seats_total integer not null check (seats_total > 0),
  seats_taken integer not null default 0,
  price_per_seat integer not null check (price_per_seat > 0),
  status public.trip_status not null default 'ouvert',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_seats_taken_range check (seats_taken between 0 and seats_total),
  constraint trips_vehicle_owner_fk foreign key (vehicle_id, driver_id) references public.vehicles(id, driver_id) on delete restrict,
  unique (id, driver_id)
);

create table public.requests (
  id uuid primary key default extensions.uuid_generate_v4(),
  passenger_id uuid not null references public.profiles(id) on delete restrict,
  origin_point_id uuid not null references public.pickup_points(id) on delete restrict,
  destination_city text not null check (destination_city in ('Douala', 'Yaoundé')),
  depart_at timestamptz not null,
  seats integer not null check (seats >= 1),
  status public.request_status not null default 'en_attente',
  trip_id uuid references public.trips(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default extensions.uuid_generate_v4(),
  request_id uuid not null references public.requests(id) on delete restrict,
  amount integer not null check (amount > 0),
  commission_rate numeric(5,4) not null check (commission_rate between 0 and 1),
  commission_amount integer not null check (commission_amount >= 0),
  driver_net integer not null check (driver_net >= 0),
  method public.payment_method not null,
  status public.payment_status not null default 'en_attente',
  provider_reference text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_paid_at_consistent check ((status in ('paye', 'rembourse')) = (paid_at is not null)),
  constraint payments_split_matches_total check (driver_net + commission_amount = amount)
);

create table public.boarding_codes (
  id uuid primary key default extensions.uuid_generate_v4(),
  request_id uuid not null unique references public.requests(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  validated_at timestamptz,
  validated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boarding_validation_fields_consistent check ((validated_at is null) = (validated_by is null)),
  unique (trip_id, code)
);

create table public.ratings (
  id uuid primary key default extensions.uuid_generate_v4(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_user_id uuid not null references public.profiles(id) on delete cascade,
  to_user_id uuid not null references public.profiles(id) on delete cascade,
  stars integer not null check (stars between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  constraint ratings_distinct_users check (from_user_id <> to_user_id),
  unique (trip_id, from_user_id, to_user_id)
);

create table public.driver_locations (
  id uuid primary key default extensions.uuid_generate_v4(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  location extensions.geography(Point, 4326) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (driver_id, trip_id),
  constraint driver_locations_trip_owner_fk foreign key (trip_id, driver_id) references public.trips(id, driver_id) on delete cascade
);

create table public.notifications (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.push_tokens (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_tokens_token_nonempty check (length(trim(token)) > 0)
);

create table public.config (
  key text primary key check (length(trim(key)) > 0),
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_admin
  );
$$;

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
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

create function public.guard_profile_admin_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_admin is distinct from old.is_admin
     and current_user not in ('postgres', 'service_role')
     and not public.is_admin() then
    raise exception 'Only an administrator may change the administrator flag';
  end if;
  return new;
end;
$$;

create function public.guard_driver_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  elsif public.is_admin() then
    if (to_jsonb(new) - array['verification_status', 'rejection_reason', 'updated_at'])
       is distinct from (to_jsonb(old) - array['verification_status', 'rejection_reason', 'updated_at']) then
      raise exception 'Administrators may only change driver verification fields here';
    end if;
  elsif new.verification_status is distinct from old.verification_status
     or new.rejection_reason is distinct from old.rejection_reason
     or new.rating_avg is distinct from old.rating_avg
     or new.rating_count is distinct from old.rating_count then
    raise exception 'Drivers cannot change their own verification status';
  end if;
  return new;
end;
$$;

create function public.guard_document_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  elsif public.is_admin() then
    if (to_jsonb(new) - array['status', 'reviewed_by', 'reviewed_at', 'updated_at'])
       is distinct from (to_jsonb(old) - array['status', 'reviewed_by', 'reviewed_at', 'updated_at']) then
      raise exception 'Administrators may only change document review fields here';
    end if;
  elsif new.status is distinct from old.status
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at then
    raise exception 'Drivers cannot change document review fields';
  end if;
  return new;
end;
$$;

create function public.guard_boarding_code_trip()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  assigned_trip uuid;
begin
  select r.trip_id into assigned_trip from public.requests r where r.id = new.request_id;
  if assigned_trip is null or assigned_trip <> new.trip_id then
    raise exception 'Boarding code trip must match its assigned request trip';
  end if;
  return new;
end;
$$;

create trigger auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create trigger profiles_guard_admin_flag before update on public.profiles
  for each row execute function public.guard_profile_admin_flag();
create trigger boarding_codes_match_request before insert or update on public.boarding_codes
  for each row execute function public.guard_boarding_code_trip();
create trigger driver_profiles_guard_verification before update on public.driver_profiles
  for each row execute function public.guard_driver_verification();
create trigger documents_guard_review before update on public.documents
  for each row execute function public.guard_document_review();

-- updated_at maintenance for mutable records.
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger driver_profiles_updated_at before update on public.driver_profiles for each row execute function public.set_updated_at();
create trigger vehicles_updated_at before update on public.vehicles for each row execute function public.set_updated_at();
create trigger documents_updated_at before update on public.documents for each row execute function public.set_updated_at();
create trigger pickup_points_updated_at before update on public.pickup_points for each row execute function public.set_updated_at();
create trigger trips_updated_at before update on public.trips for each row execute function public.set_updated_at();
create trigger requests_updated_at before update on public.requests for each row execute function public.set_updated_at();
create trigger payments_updated_at before update on public.payments for each row execute function public.set_updated_at();
create trigger boarding_codes_updated_at before update on public.boarding_codes for each row execute function public.set_updated_at();
create trigger driver_locations_updated_at before update on public.driver_locations for each row execute function public.set_updated_at();
create trigger notifications_updated_at before update on public.notifications for each row execute function public.set_updated_at();
create trigger push_tokens_updated_at before update on public.push_tokens for each row execute function public.set_updated_at();
create trigger config_updated_at before update on public.config for each row execute function public.set_updated_at();

create function public.get_contact(p_request_id uuid)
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

create function public.nearest_points(
  p_lat double precision,
  p_lng double precision,
  p_destination_city text,
  p_from_time timestamptz,
  p_to_time timestamptz,
  p_seats integer
)
returns table (
  point_id uuid,
  point_name text,
  city text,
  latitude double precision,
  longitude double precision,
  distance_meters double precision,
  next_departure_at timestamptz,
  seats_left integer,
  price_per_seat integer,
  trip_id uuid
)
language sql
stable
set search_path = ''
as $$
  with search_origin as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as location
  )
  select
    point.id,
    point.name,
    point.city,
    extensions.st_y(point.location::extensions.geometry),
    extensions.st_x(point.location::extensions.geometry),
    extensions.st_distance(point.location, search_origin.location),
    trip.depart_at,
    trip.seats_total - trip.seats_taken,
    trip.price_per_seat,
    trip.id
  from public.trips trip
  join public.pickup_points point on point.id = trip.origin_point_id and point.active
  cross join search_origin
  where p_lat between -90 and 90
    and p_lng between -180 and 180
    and p_seats >= 1
    and p_from_time <= p_to_time
    and p_destination_city in ('Douala', 'Yaoundé')
    and trip.destination_city = p_destination_city
    and trip.depart_at between p_from_time and p_to_time
    and trip.status in ('ouvert', 'confirme')
    and trip.seats_total - trip.seats_taken >= p_seats
    and extensions.st_dwithin(point.location, search_origin.location, 1000000)
  order by point.location operator(extensions.<->) search_origin.location, trip.depart_at;
$$;

create function private.is_request_party(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.requests r
    left join public.trips t on t.id = r.trip_id
    where r.id = p_request_id
      and (r.passenger_id = (select auth.uid()) or t.driver_id = (select auth.uid()))
  );
$$;

create function private.is_paid_trip_passenger(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.requests r
    join public.payments payment on payment.request_id = r.id and payment.status = 'paye'
    where r.trip_id = p_trip_id and r.passenger_id = (select auth.uid())
  );
$$;

create function private.can_rate_trip(p_trip_id uuid, p_from_user_id uuid, p_to_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trips t
    where t.id = p_trip_id and t.status = 'termine'
      and (
        (t.driver_id = p_from_user_id and exists (
          select 1 from public.requests r where r.trip_id = t.id and r.passenger_id = p_to_user_id
        ))
        or (t.driver_id = p_to_user_id and exists (
          select 1 from public.requests r where r.trip_id = t.id and r.passenger_id = p_from_user_id
        ))
      )
  );
$$;

create function public.open_requests_for_driver(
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
    where dp.user_id = auth.uid()
      and dp.verification_status = 'valide'
      and dp.is_online
  ) then
    raise exception 'Accès réservé aux conducteurs vérifiés et en ligne';
  end if;
  if p_driver_lat not between -90 and 90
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

-- Foreign-key and query indexes, including GiST indexes used by the PostGIS RPCs.
create index driver_profiles_status_online_idx on public.driver_profiles (verification_status, is_online);
create index vehicles_driver_id_idx on public.vehicles (driver_id);
create index documents_driver_id_idx on public.documents (driver_id);
create index documents_reviewed_by_idx on public.documents (reviewed_by);
create index pickup_points_active_city_idx on public.pickup_points (city) where active;
create index pickup_points_location_gix on public.pickup_points using gist (location);
create index trips_driver_id_idx on public.trips (driver_id);
create index trips_vehicle_id_idx on public.trips (vehicle_id);
create index trips_origin_point_id_idx on public.trips (origin_point_id);
create index trips_destination_departure_idx on public.trips (destination_city, depart_at);
create index trips_status_departure_idx on public.trips (status, depart_at);
create index requests_passenger_id_idx on public.requests (passenger_id);
create index requests_origin_point_id_idx on public.requests (origin_point_id);
create index requests_trip_id_idx on public.requests (trip_id);
create index requests_status_departure_idx on public.requests (status, depart_at) where trip_id is null;
create index payments_request_id_idx on public.payments (request_id);
create index payments_status_idx on public.payments (status);
create index boarding_codes_trip_id_idx on public.boarding_codes (trip_id);
create index boarding_codes_validated_by_idx on public.boarding_codes (validated_by);
create index ratings_trip_id_idx on public.ratings (trip_id);
create index ratings_from_user_idx on public.ratings (from_user_id);
create index ratings_to_user_idx on public.ratings (to_user_id);
create index driver_locations_trip_id_idx on public.driver_locations (trip_id);
create index driver_locations_location_gix on public.driver_locations using gist (location);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index push_tokens_user_id_idx on public.push_tokens (user_id);

-- Explicit privileges plus RLS: clients receive only the operations with a policy below.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.pickup_points, public.config, public.trips to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.driver_profiles, public.vehicles, public.documents,
  public.pickup_points, public.trips, public.requests, public.payments, public.boarding_codes,
  public.ratings, public.driver_locations, public.notifications, public.push_tokens, public.config to authenticated;

alter table public.profiles enable row level security;
alter table public.driver_profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.documents enable row level security;
alter table public.pickup_points enable row level security;
alter table public.trips enable row level security;
alter table public.requests enable row level security;
alter table public.payments enable row level security;
alter table public.boarding_codes enable row level security;
alter table public.ratings enable row level security;
alter table public.driver_locations enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.config enable row level security;
alter table storage.objects enable row level security;

create policy profiles_select_self_or_admin on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy driver_profiles_select_owner_admin on public.driver_profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy driver_profiles_insert_owner on public.driver_profiles for insert to authenticated
  with check (user_id = (select auth.uid()) and verification_status = 'non_soumis' and rejection_reason is null
    and rating_avg = 0 and rating_count = 0 and not is_online);
create policy driver_profiles_update_owner_admin on public.driver_profiles for update to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()))
  with check (user_id = (select auth.uid()) or (select public.is_admin()));

create policy vehicles_select_owner_admin on public.vehicles for select to authenticated
  using (driver_id = (select auth.uid()) or (select public.is_admin()));
create policy vehicles_insert_owner on public.vehicles for insert to authenticated
  with check (driver_id = (select auth.uid()));
create policy vehicles_update_owner on public.vehicles for update to authenticated
  using (driver_id = (select auth.uid())) with check (driver_id = (select auth.uid()));
create policy vehicles_delete_owner on public.vehicles for delete to authenticated
  using (driver_id = (select auth.uid()));

create policy documents_select_owner_admin on public.documents for select to authenticated
  using (driver_id = (select auth.uid()) or (select public.is_admin()));
create policy documents_insert_owner on public.documents for insert to authenticated
  with check (driver_id = (select auth.uid()) and status = 'non_soumis' and reviewed_by is null and reviewed_at is null);
create policy documents_update_owner_admin on public.documents for update to authenticated
  using (driver_id = (select auth.uid()) or (select public.is_admin()))
  with check (driver_id = (select auth.uid()) or (select public.is_admin()));
create policy documents_delete_owner on public.documents for delete to authenticated
  using (driver_id = (select auth.uid()));

create policy pickup_points_select_public on public.pickup_points for select to anon, authenticated using (true);
create policy pickup_points_admin_insert on public.pickup_points for insert to authenticated with check ((select public.is_admin()));
create policy pickup_points_admin_update on public.pickup_points for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy pickup_points_admin_delete on public.pickup_points for delete to authenticated using ((select public.is_admin()));

create policy trips_select_public_open on public.trips for select to anon, authenticated
  using (status in ('ouvert', 'confirme'));
create policy trips_select_owner on public.trips for select to authenticated
  using (driver_id = (select auth.uid()) or (select public.is_admin()));
create policy trips_insert_driver_admin on public.trips for insert to authenticated
  with check (driver_id = (select auth.uid()) or (select public.is_admin()));
create policy trips_update_driver_admin on public.trips for update to authenticated
  using (driver_id = (select auth.uid()) or (select public.is_admin()))
  with check (driver_id = (select auth.uid()) or (select public.is_admin()));
create policy trips_admin_all on public.trips for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy requests_select_passenger on public.requests for select to authenticated
  using (passenger_id = (select auth.uid()));
create policy requests_insert_passenger on public.requests for insert to authenticated
  with check (passenger_id = (select auth.uid()) and trip_id is null and status = 'en_attente');

create policy payments_select_parties_admin on public.payments for select to authenticated
  using ((select public.is_admin()) or (select private.is_request_party(request_id)));
create policy payments_admin_insert on public.payments for insert to authenticated with check ((select public.is_admin()));
create policy payments_admin_update on public.payments for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy payments_admin_delete on public.payments for delete to authenticated using ((select public.is_admin()));

create policy boarding_codes_select_parties_admin on public.boarding_codes for select to authenticated
  using ((select public.is_admin()) or (select private.is_request_party(request_id)));
create policy boarding_codes_admin_insert on public.boarding_codes for insert to authenticated with check ((select public.is_admin()));
create policy boarding_codes_admin_update on public.boarding_codes for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy boarding_codes_admin_delete on public.boarding_codes for delete to authenticated using ((select public.is_admin()));

create policy ratings_select_parties_admin on public.ratings for select to authenticated
  using (
    (select public.is_admin()) or from_user_id = (select auth.uid()) or to_user_id = (select auth.uid())
  );
create policy ratings_insert_after_completed_trip on public.ratings for insert to authenticated
  with check (
    from_user_id = (select auth.uid())
    and (select private.can_rate_trip(trip_id, from_user_id, to_user_id))
  );

create policy driver_locations_insert_active_driver on public.driver_locations for insert to authenticated
  with check (
    driver_id = (select auth.uid()) and exists (
      select 1 from public.trips t where t.id = driver_locations.trip_id
        and t.driver_id = (select auth.uid()) and t.status = 'en_cours'
    )
  );
create policy driver_locations_update_active_driver on public.driver_locations for update to authenticated
  using (driver_id = (select auth.uid()) and exists (
    select 1 from public.trips t where t.id = driver_locations.trip_id and t.driver_id = (select auth.uid()) and t.status = 'en_cours'
  ))
  with check (driver_id = (select auth.uid()) and exists (
    select 1 from public.trips t where t.id = driver_locations.trip_id and t.driver_id = (select auth.uid()) and t.status = 'en_cours'
  ));
create policy driver_locations_select_paid_passenger on public.driver_locations for select to authenticated
  using ((select private.is_paid_trip_passenger(trip_id)));

create policy notifications_owner_select on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_owner_insert on public.notifications for insert to authenticated with check (user_id = (select auth.uid()));
create policy notifications_owner_update on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_owner_delete on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

create policy push_tokens_owner_select on public.push_tokens for select to authenticated using (user_id = (select auth.uid()));
create policy push_tokens_owner_insert on public.push_tokens for insert to authenticated with check (user_id = (select auth.uid()));
create policy push_tokens_owner_update on public.push_tokens for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_tokens_owner_delete on public.push_tokens for delete to authenticated using (user_id = (select auth.uid()));

create policy config_select_public on public.config for select to anon, authenticated using (true);
create policy config_admin_insert on public.config for insert to authenticated with check ((select public.is_admin()));
create policy config_admin_update on public.config for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy config_admin_delete on public.config for delete to authenticated using ((select public.is_admin()));

-- Narrow RPC permissions. The two search RPCs never return contact details.
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.get_contact(uuid) from public, anon;
grant execute on function public.get_contact(uuid) to authenticated;
revoke all on function private.is_request_party(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_request_party(uuid) to authenticated;
revoke all on function private.is_paid_trip_passenger(uuid) from public, anon;
grant execute on function private.is_paid_trip_passenger(uuid) to authenticated;
revoke all on function private.can_rate_trip(uuid, uuid, uuid) from public, anon;
grant execute on function private.can_rate_trip(uuid, uuid, uuid) to authenticated;
revoke all on function public.nearest_points(double precision, double precision, text, timestamptz, timestamptz, integer) from public;
grant execute on function public.nearest_points(double precision, double precision, text, timestamptz, timestamptz, integer) to anon, authenticated;
revoke all on function public.open_requests_for_driver(double precision, double precision, double precision) from public, anon;
grant execute on function public.open_requests_for_driver(double precision, double precision, double precision) to authenticated;

-- Keep internal trigger helpers unavailable as client RPCs.
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.guard_profile_admin_flag() from public, anon, authenticated;
revoke all on function public.guard_driver_verification() from public, anon, authenticated;
revoke all on function public.guard_document_review() from public, anon, authenticated;
revoke all on function public.guard_boarding_code_trip() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

insert into storage.buckets (id, name, public)
values ('driver-documents', 'driver-documents', false), ('avatars', 'avatars', true), ('vehicle-photos', 'vehicle-photos', true)
on conflict (id) do update set public = excluded.public;

create policy driver_documents_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy driver_documents_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'driver-documents' and (select public.is_admin()));
create policy driver_documents_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy driver_documents_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy driver_documents_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'driver-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'avatars');
create policy avatars_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy vehicle_photos_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'vehicle-photos');
create policy vehicle_photos_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'vehicle-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy vehicle_photos_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'vehicle-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'vehicle-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy vehicle_photos_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'vehicle-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Supabase creates this publication locally; add only requested tables and remain safe if already present.
do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['requests', 'trips', 'driver_locations', 'notifications'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;
