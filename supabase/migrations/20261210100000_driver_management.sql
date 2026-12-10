alter table public.vehicles
  add column if not exists year integer;
alter table public.vehicles
  add column if not exists review_status public.verification_status not null default 'non_soumis',
  add column if not exists review_rejection_reason text;

alter table public.vehicles
  drop constraint if exists vehicles_year_range;
alter table public.vehicles
  add constraint vehicles_year_range check (year is null or year between 1950 and 2100);

insert into public.config(key, value)
values ('max_vehicle_seats', '100'::jsonb)
on conflict (key) do nothing;

update storage.buckets
set public = true
where id = 'vehicle-photos';

drop policy if exists vehicle_photos_authenticated_read on storage.objects;
drop policy if exists vehicle_photos_public_read on storage.objects;
create policy vehicle_photos_public_read
on storage.objects for select to anon, authenticated
using (bucket_id = 'vehicle-photos');

create table if not exists public.driver_service_preferences (
  driver_id uuid not null references public.profiles(id) on delete cascade,
  service public.service_type not null check (service in ('pro', 'partage')),
  pickup_point_ids uuid[] not null default '{}',
  days text[] not null default '{}',
  departure_time time not null default '08:00',
  seats integer not null check (seats > 0),
  price_per_seat integer,
  updated_at timestamptz not null default now(),
  primary key (driver_id, service)
);

alter table public.driver_service_preferences enable row level security;
grant select on public.driver_service_preferences to authenticated;
revoke insert, update, delete on public.driver_service_preferences from authenticated;
drop policy if exists driver_service_preferences_owner_admin_read on public.driver_service_preferences;
create policy driver_service_preferences_owner_admin_read
on public.driver_service_preferences for select to authenticated
using (driver_id = (select auth.uid()) or public.is_admin());

create table if not exists public.driver_verification_audit (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  decision text not null check (decision in ('valide', 'refuse')),
  reason text,
  created_at timestamptz not null default now()
);

alter table public.driver_verification_audit enable row level security;
grant select on public.driver_verification_audit to authenticated;
revoke insert, update, delete on public.driver_verification_audit from authenticated;
drop policy if exists driver_verification_audit_admin_read on public.driver_verification_audit;
create policy driver_verification_audit_admin_read
on public.driver_verification_audit for select to authenticated
using (public.is_admin());

create or replace function public.guard_driver_service_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.services is distinct from old.services
     and current_user not in ('postgres', 'service_role')
     and not public.is_admin() then
    raise exception 'Use the service change flow to update driver services.';
  end if;
  return new;
end;
$$;

drop trigger if exists driver_profiles_guard_service_change on public.driver_profiles;
create trigger driver_profiles_guard_service_change
before update of services on public.driver_profiles
for each row execute function public.guard_driver_service_change();
revoke all on function public.guard_driver_service_change() from public, anon, authenticated;

create or replace function public.save_driver_vehicle(
  p_brand text,
  p_model text,
  p_color text,
  p_plate text,
  p_seats integer,
  p_year integer,
  p_has_ac boolean,
  p_photo_url text,
  p_vehicle_type text
)
returns public.vehicles
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  max_seats integer;
  vehicle_row public.vehicles%rowtype;
  photo_path text;
  normalized_plate text := upper(regexp_replace(trim(coalesce(p_plate, '')), '\s+', ' ', 'g'));
begin
  if caller_id is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = caller_id and p.is_driver
  ) then raise exception 'Compte conducteur requis.'; end if;
  if not exists (select 1 from public.driver_profiles d where d.user_id = caller_id) then
    raise exception 'Profil conducteur introuvable.';
  end if;
  select coalesce((c.value #>> '{}')::integer, 100) into max_seats
  from public.config c where c.key = 'max_vehicle_seats';
  max_seats := coalesce(max_seats, 100);
  if coalesce(trim(p_brand), '') = '' or length(p_brand) > 60
     or coalesce(trim(p_model), '') = '' or length(p_model) > 60
     or coalesce(trim(p_color), '') = '' or length(p_color) > 40
     or normalized_plate = '' or length(normalized_plate) > 20 then
    raise exception 'Renseignez la marque, le modèle, la couleur et la plaque.';
  end if;
  if p_seats is null or p_seats < 1 or p_seats > max_seats then
    raise exception 'Le nombre de places doit être compris entre 1 et %.', max_seats;
  end if;
  if p_year is null or p_year < 1950 or p_year > extract(year from current_date)::integer + 1 then
    raise exception 'Saisissez une année de véhicule valide.';
  end if;
  if p_photo_url is null or p_photo_url = '' then raise exception 'Une photo du véhicule est requise.'; end if;
  photo_path := split_part(p_photo_url, '/storage/v1/object/public/vehicle-photos/', 2);
  photo_path := split_part(photo_path, '?', 1);
  if photo_path not like caller_id::text || '/%'
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id = 'vehicle-photos' and o.name = photo_path
     ) then
    raise exception 'La photo doit être envoyée dans votre dossier véhicule.';
  end if;
  if p_vehicle_type not in ('berline', 'minibus', 'pick_up', 'camion') then
    raise exception 'Type de véhicule invalide.';
  end if;

  select * into vehicle_row from public.vehicles
  where driver_id = caller_id
  order by created_at desc
  limit 1
  for update;

  if found then
    update public.vehicles set
      brand = trim(p_brand), model = trim(p_model), color = trim(p_color),
      plate = normalized_plate, seats = p_seats, year = p_year, has_ac = p_has_ac,
      review_status = case when vehicle_row.photo_url is distinct from p_photo_url then 'non_soumis'::public.verification_status else vehicle_row.review_status end,
      review_rejection_reason = case when vehicle_row.photo_url is distinct from p_photo_url then null else vehicle_row.review_rejection_reason end,
      photo_url = p_photo_url, vehicle_type = p_vehicle_type
    where id = vehicle_row.id
    returning * into vehicle_row;
  else
    insert into public.vehicles(
      driver_id, brand, model, color, plate, seats, year, has_ac, photo_url, vehicle_type
    ) values (
      caller_id, trim(p_brand), trim(p_model), trim(p_color), normalized_plate,
      p_seats, p_year, p_has_ac, p_photo_url, p_vehicle_type
    ) returning * into vehicle_row;
  end if;
  return vehicle_row;
end;
$$;
revoke all on function public.save_driver_vehicle(text, text, text, text, integer, integer, boolean, text, text) from public, anon;
grant execute on function public.save_driver_vehicle(text, text, text, text, integer, integer, boolean, text, text) to authenticated;
revoke insert, update, delete on public.vehicles from authenticated;

create or replace function public.change_driver_service(p_service public.service_type)
returns public.driver_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  vehicle_row public.vehicles%rowtype;
  preference_row public.driver_service_preferences%rowtype;
  minimum_seats integer;
  min_price integer;
  max_price integer;
  config_price integer;
  driver_row public.driver_profiles%rowtype;
begin
  if caller_id is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  if p_service is null or p_service not in ('pro', 'partage') then raise exception 'Service invalide.'; end if;
  if not exists (select 1 from public.profiles p where p.id = caller_id and p.is_driver) then
    raise exception 'Compte conducteur requis.';
  end if;
  select * into vehicle_row from public.vehicles
  where driver_id = caller_id order by created_at desc limit 1;
  if not found then raise exception 'Ajoutez un véhicule avant de choisir un service.'; end if;
  select coalesce((value #>> '{}')::integer, 1) into minimum_seats
  from public.config
  where key = case p_service when 'pro' then 'min_seats_pro' else 'min_seats_partage' end;
  minimum_seats := coalesce(minimum_seats, 1);
  if vehicle_row.seats < minimum_seats then
    raise exception 'Votre véhicule ne dispose pas des places minimales requises pour ce service.';
  end if;
  select * into preference_row from public.driver_service_preferences preferences
  where preferences.driver_id = caller_id and preferences.service = p_service;
  if not found then
    raise exception 'Enregistrez les détails du service avant de l’activer.';
  end if;
  if preference_row.seats < minimum_seats or preference_row.seats > vehicle_row.seats then
    raise exception 'Le nombre de places enregistré ne respecte plus les limites du véhicule ou du service.';
  end if;
  if coalesce(cardinality(preference_row.pickup_point_ids), 0) = 0
     or exists (
       select 1 from unnest(preference_row.pickup_point_ids) as selected_point(id)
       where not exists (select 1 from public.pickup_points p where p.id = selected_point.id and p.active)
     ) then
    raise exception 'Les points de départ enregistrés ne sont plus disponibles.';
  end if;
  if p_service = 'pro' then
    select coalesce((value #>> '{}')::integer, 0) into config_price
    from public.config where key = 'price_per_seat_pro';
    if preference_row.price_per_seat is distinct from coalesce(config_price, 0) then
      raise exception 'Le tarif Combi Pro a changé. Enregistrez à nouveau le service.';
    end if;
  else
    select coalesce((value #>> '{}')::integer, 0) into min_price
    from public.config where key = 'partage_price_min';
    select coalesce((value #>> '{}')::integer, 0) into max_price
    from public.config where key = 'partage_price_max';
    if preference_row.price_per_seat is null
       or preference_row.price_per_seat < coalesce(min_price, 0)
       or preference_row.price_per_seat > coalesce(max_price, 0) then
      raise exception 'Le prix Combi Partage enregistré ne respecte plus la fourchette autorisée.';
    end if;
  end if;
  update public.driver_profiles set services = array[p_service]::public.service_type[], updated_at = now()
  where user_id = caller_id returning * into driver_row;
  if not found then raise exception 'Profil conducteur introuvable.'; end if;
  return driver_row;
end;
$$;
revoke all on function public.change_driver_service(public.service_type) from public, anon;
grant execute on function public.change_driver_service(public.service_type) to authenticated;

create or replace function public.save_driver_service_preferences(
  p_service public.service_type,
  p_pickup_point_ids uuid[],
  p_days text[],
  p_departure_time time,
  p_seats integer,
  p_price_per_seat integer
)
returns public.driver_service_preferences
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  vehicle_seats integer;
  min_seats integer;
  min_price integer;
  max_price integer;
  config_value integer;
  result public.driver_service_preferences%rowtype;
begin
  if caller_id is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  if p_service is null or p_service not in ('pro', 'partage') then raise exception 'Service invalide.'; end if;
  if not exists (select 1 from public.driver_profiles d where d.user_id = caller_id) then
    raise exception 'Profil conducteur introuvable.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = caller_id and p.is_driver) then
    raise exception 'Compte conducteur requis.';
  end if;
  select v.seats into vehicle_seats
  from public.vehicles v where v.driver_id = caller_id order by v.created_at desc limit 1;
  if vehicle_seats is null then raise exception 'Ajoutez un véhicule avant de modifier les services.'; end if;
  if p_departure_time is null or p_seats is null
     or coalesce(cardinality(p_pickup_point_ids), 0) = 0
     or exists (
       select 1 from unnest(p_pickup_point_ids) as selected_point(id)
       where not exists (select 1 from public.pickup_points p where p.id = selected_point.id and p.active)
     ) then
    raise exception 'Choisissez des points de départ actifs.';
  end if;
  if coalesce(cardinality(p_days), 0) = 0
     or exists (
       select 1 from unnest(p_days) as selected_day(day_name)
       where selected_day.day_name not in ('lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche')
     ) then raise exception 'Choisissez des jours valides.'; end if;

  select coalesce((value #>> '{}')::integer, 1) into min_seats
  from public.config where key = case p_service when 'pro' then 'min_seats_pro' else 'min_seats_partage' end;
  min_seats := coalesce(min_seats, 1);
  if p_seats < min_seats or p_seats > vehicle_seats then
    raise exception 'Le nombre de places doit respecter les limites de votre véhicule et du service.';
  end if;
  if p_service = 'pro' then
    select coalesce((value #>> '{}')::integer, 0) into config_value
    from public.config where key = 'price_per_seat_pro';
    if p_price_per_seat is distinct from config_value then
      raise exception 'Le tarif Combi Pro est fixe.';
    end if;
  else
    select coalesce((value #>> '{}')::integer, 0) into min_price
    from public.config where key = 'partage_price_min';
    select coalesce((value #>> '{}')::integer, 0) into max_price
    from public.config where key = 'partage_price_max';
    if p_price_per_seat is null or p_price_per_seat < min_price or p_price_per_seat > max_price then
      raise exception 'Le prix Combi Partage doit respecter la fourchette autorisée.';
    end if;
  end if;
  insert into public.driver_service_preferences(
    driver_id, service, pickup_point_ids, days, departure_time, seats, price_per_seat
  ) values (
    caller_id, p_service, p_pickup_point_ids, p_days, p_departure_time, p_seats, p_price_per_seat
  )
  on conflict (driver_id, service) do update set
    pickup_point_ids = excluded.pickup_point_ids,
    days = excluded.days,
    departure_time = excluded.departure_time,
    seats = excluded.seats,
    price_per_seat = excluded.price_per_seat,
    updated_at = now()
  returning * into result;
  return result;
end;
$$;
revoke all on function public.save_driver_service_preferences(public.service_type, uuid[], text[], time, integer, integer) from public, anon;
grant execute on function public.save_driver_service_preferences(public.service_type, uuid[], text[], time, integer, integer) to authenticated;

create or replace function public.review_driver_verification(
  p_driver_id uuid,
  p_decision text,
  p_reason text default null
)
returns public.driver_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  reviewer_id uuid := auth.uid();
  driver_row public.driver_profiles%rowtype;
  normalized_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if reviewer_id is null or not public.is_admin() then
    raise exception 'Accès réservé à l’administration.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('valide', 'refuse') then raise exception 'Décision invalide.'; end if;
  if p_decision = 'refuse' and normalized_reason is null then
    raise exception 'Un motif est obligatoire pour refuser un dossier.';
  end if;
  select * into driver_row from public.driver_profiles
  where user_id = p_driver_id and verification_status = 'en_verification'
  for update;
  if not found then raise exception 'Aucun dossier en attente pour ce conducteur.'; end if;

  update public.documents set
    status = p_decision::public.verification_status,
    reviewed_by = reviewer_id,
    reviewed_at = now(),
    rejection_reason = case when p_decision = 'refuse' then normalized_reason else null end,
    updated_at = now()
  where driver_id = p_driver_id and status = 'en_verification';

  update public.driver_profiles set
    verification_status = p_decision::public.verification_status,
    rejection_reason = case when p_decision = 'refuse' then normalized_reason else null end,
    is_online = case when p_decision = 'refuse' then false else is_online end,
    updated_at = now()
  where user_id = p_driver_id returning * into driver_row;

  update public.vehicles set
    review_status = p_decision::public.verification_status,
    review_rejection_reason = case when p_decision = 'refuse' then normalized_reason else null end,
    updated_at = now()
  where id = (
    select v.id from public.vehicles v
    where v.driver_id = p_driver_id
    order by v.created_at desc
    limit 1
  );

  insert into public.driver_verification_audit(driver_id, reviewer_id, decision, reason)
  values (p_driver_id, reviewer_id, p_decision, normalized_reason);
  return driver_row;
end;
$$;
revoke all on function public.review_driver_verification(uuid, text, text) from public, anon;
grant execute on function public.review_driver_verification(uuid, text, text) to authenticated;

create or replace function public.submit_verification()
returns public.driver_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  driver_row public.driver_profiles%rowtype;
  vehicle_row public.vehicles%rowtype;
  profile_row public.profiles%rowtype;
  missing_items text[] := array[]::text[];
  missing_documents text;
begin
  if caller_id is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  select * into profile_row from public.profiles where id = caller_id and is_driver;
  if not found then raise exception 'Votre compte conducteur n’est pas activé.'; end if;
  if coalesce(trim(profile_row.full_name), '') = '' or coalesce(trim(profile_row.phone), '') = '' then
    missing_items := array_append(missing_items, 'Profil conducteur complet');
  end if;
  select * into driver_row from public.driver_profiles where user_id = caller_id for update;
  if not found then raise exception 'Profil conducteur introuvable.'; end if;
  select * into vehicle_row from public.vehicles v where v.driver_id = caller_id order by v.created_at desc limit 1;
  if not found or vehicle_row.photo_url is null or vehicle_row.year is null or vehicle_row.review_status = 'refuse' then
    missing_items := array_append(missing_items, 'Véhicule complet avec photo');
  elsif 'cargo'::public.service_type = any(driver_row.services) and vehicle_row.vehicle_type not in ('pick_up', 'camion') then
    missing_items := array_append(missing_items, 'Véhicule adapté au service Cargo (pick-up ou camion)');
  end if;

  select string_agg(required.label, ', ' order by required.label) into missing_documents
  from (values
    ('permis'::public.doc_type, 'Permis de conduire'),
    ('carte_grise'::public.doc_type, 'Carte grise du véhicule'),
    ('assurance'::public.doc_type, 'Assurance en cours de validité'),
    ('piece_identite'::public.doc_type, 'Pièce d’identité')
  ) as required(doc_type, label)
  where not exists (
    select 1
    from public.documents d
    where d.driver_id = caller_id
      and d.doc_type = required.doc_type
      and d.id = (
        select latest.id
        from public.documents latest
        where latest.driver_id = caller_id and latest.doc_type = required.doc_type
        order by latest.created_at desc, latest.id desc
        limit 1
      )
      and d.status <> 'refuse'
      and exists (
        select 1 from storage.objects o
        where o.bucket_id = 'driver-documents' and o.name = d.storage_path
      )
  );
  if missing_documents is not null then missing_items := array_append(missing_items, missing_documents); end if;

  if cardinality(missing_items) > 0 then
    raise exception 'Éléments à compléter : %', array_to_string(missing_items, ', ');
  end if;
  if driver_row.verification_status = 'valide' then raise exception 'Votre compte est déjà vérifié.'; end if;
  update public.documents set status = 'en_verification', reviewed_by = null, reviewed_at = null,
    rejection_reason = null, updated_at = now()
  where driver_id = caller_id and status in ('non_soumis', 'refuse')
    and doc_type in ('permis', 'carte_grise', 'assurance', 'piece_identite');
  update public.driver_profiles set verification_status = 'en_verification', rejection_reason = null, updated_at = now()
  where user_id = caller_id returning * into driver_row;
  update public.vehicles set review_status = 'en_verification', review_rejection_reason = null, updated_at = now()
  where id = vehicle_row.id;
  return driver_row;
end;
$$;
revoke all on function public.submit_verification() from public, anon;
grant execute on function public.submit_verification() to authenticated;
