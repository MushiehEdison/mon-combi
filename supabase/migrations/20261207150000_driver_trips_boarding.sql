-- Step 9: driver trips, atomic request acceptance, passenger notifications and boarding validation.
-- All callable business actions derive the actor from auth.uid().
insert into public.config(key,value) values ('min_seats_partage','1'::jsonb)
on conflict(key) do nothing;
insert into public.config(key,value) values ('min_seats_pro','1'::jsonb)
on conflict(key) do nothing;
insert into public.config(key,value) values ('cancel_hours_before','2'::jsonb)
on conflict(key) do nothing;
alter table public.trips add column if not exists driver_arrived_at timestamptz;
alter table public.trips add column if not exists cancellation_reason text;

-- Realtime needs a matching SELECT policy; drivers only see pending open requests
-- and pending requests assigned to their own trip. There is no phone on requests.
create policy requests_select_verified_driver_feed on public.requests for select to authenticated
  using (
    status='en_attente' and depart_at>now()
    and exists(select 1 from public.driver_profiles dp where dp.user_id=(select auth.uid()) and dp.verification_status='valide' and dp.is_online)
    and (trip_id is null or exists(select 1 from public.trips t where t.id=requests.trip_id and t.driver_id=(select auth.uid())))
  );

-- Keep passenger request creation compatible with seats_taken now tracking accepted requests.
-- Pending requests reserve remaining capacity; accepted requests are already counted in seats_taken.
create or replace function public.create_request(
  p_origin_point_id uuid,p_destination_city text,p_depart_at timestamptz,p_seats integer,
  p_trip_id uuid default null,p_destination_label text default null
) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); pickup public.pickup_points%rowtype; chosen_trip public.trips%rowtype;
  unit_price integer; result public.requests%rowtype; open_price integer; pending_seats integer;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  if p_seats is null or p_seats<1 or p_seats>10 then raise exception 'Le nombre de places doit être compris entre 1 et 10.'; end if;
  if p_depart_at is null or p_depart_at<=now() then raise exception 'Le départ doit être dans le futur.'; end if;
  if p_destination_city is null or p_destination_city not in ('Douala','Yaoundé') then raise exception 'Ville d’arrivée invalide.'; end if;
  select * into pickup from public.pickup_points where id=p_origin_point_id and active for share;
  if not found then raise exception 'Ce point de rendez-vous est indisponible.'; end if;
  if pickup.city=p_destination_city then raise exception 'La ville d’arrivée doit être différente du départ.'; end if;
  if p_trip_id is not null then
    select * into chosen_trip from public.trips where id=p_trip_id for update;
    if not found or chosen_trip.status not in ('ouvert','confirme') or chosen_trip.depart_at<=now()
      or chosen_trip.origin_point_id<>p_origin_point_id or chosen_trip.destination_city<>p_destination_city
      or chosen_trip.depart_at<>p_depart_at or chosen_trip.service='cargo' then raise exception 'Ce départ n’est plus disponible.'; end if;
    select coalesce(sum(r.seats),0)::integer into pending_seats from public.requests r where r.trip_id=chosen_trip.id and r.status='en_attente';
    if chosen_trip.seats_total-chosen_trip.seats_taken-pending_seats<p_seats then raise exception 'Il ne reste pas assez de places pour ce départ.'; end if;
    if exists(select 1 from public.requests r where r.trip_id=chosen_trip.id and r.passenger_id=actor and r.status in ('en_attente','confirmee','payee','en_cours')) then raise exception 'Vous avez déjà une demande active pour ce départ.'; end if;
    unit_price:=chosen_trip.price_per_seat;
  else
    select coalesce((c.value #>> '{}')::integer,0) into open_price from public.config c where c.key='price_per_seat_pro';
    if coalesce(open_price,0)<=0 then raise exception 'Le tarif des demandes ouvertes n’est pas configuré.'; end if;
    unit_price:=open_price;
  end if;
  insert into public.requests(passenger_id,origin_point_id,destination_city,depart_at,seats,status,trip_id,destination_label,price_per_seat)
  values(actor,p_origin_point_id,p_destination_city,p_depart_at,p_seats,'en_attente',p_trip_id,nullif(trim(p_destination_label),''),unit_price) returning * into result;
  return result;
end $$;
revoke all on function public.create_request(uuid,text,timestamptz,integer,uuid,text) from public,anon;
grant execute on function public.create_request(uuid,text,timestamptz,integer,uuid,text) to authenticated;

-- Accepted, unpaid seats are released when their owner cancels before payment.
create or replace function public.cancel_request(p_request_id uuid) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); r public.requests%rowtype; t public.trips%rowtype; threshold integer; result public.requests%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  select * into r from public.requests where id=p_request_id and passenger_id=actor for update;
  if not found then raise exception 'Demande introuvable.' using errcode='P0002'; end if;
  if r.status not in ('en_attente','confirmee') or exists(select 1 from public.payments where request_id=r.id and paid_at is not null) then raise exception 'Cette demande ne peut plus être annulée.'; end if;
  if r.status='confirmee' and r.trip_id is not null then
    select * into t from public.trips where id=r.trip_id for update;
    update public.trips set seats_taken=greatest(0,seats_taken-r.seats),updated_at=now() where id=t.id returning * into t;
    select coalesce((value #>> '{}')::integer,1) into threshold from public.config where key=case t.service when 'pro' then 'min_seats_pro' else 'min_seats_partage' end;
    if t.status='confirme' and t.seats_taken<coalesce(threshold,1) then
      update public.trips set status='ouvert',updated_at=now() where id=t.id;
      insert into public.notifications(user_id,title,body,data)
        select passenger_id,'Départ en attente','Une place s’est libérée. Le départ attend de nouveau le minimum de passagers.',jsonb_build_object('trip_id',t.id,'request_id',id)
        from public.requests where trip_id=t.id and status in ('confirmee','payee');
    end if;
  end if;
  update public.requests set status='annulee',updated_at=now() where id=r.id returning * into result;
  return result;
end $$;
revoke all on function public.cancel_request(uuid) from public,anon;
grant execute on function public.cancel_request(uuid) to authenticated;

create or replace function public.driver_publish_trip(
  p_service public.service_type, p_origin_point_id uuid, p_destination_city text,
  p_depart_at timestamptz, p_seats_offered integer, p_price integer
) returns public.trips
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); dp public.driver_profiles%rowtype; v public.vehicles%rowtype;
  pt public.pickup_points%rowtype; cfg integer; min_required integer; result public.trips%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  select * into dp from public.driver_profiles where user_id=actor for share;
  if not found or dp.verification_status <> 'valide' then raise exception 'Le compte conducteur doit être vérifié.'; end if;
  if p_service is null then raise exception 'Choisissez un service.'; end if;
  if not (p_service = any(dp.services)) then raise exception 'Ce service n’est pas activé sur votre compte.'; end if;
  if p_service = 'cargo' then raise exception 'Le service Cargo est en test et ne publie pas encore de places passager.'; end if;
  if p_seats_offered is null or p_seats_offered < 1 or p_seats_offered > 100 then raise exception 'Nombre de places invalide.'; end if;
  select coalesce((value #>> '{}')::integer,1) into min_required from public.config where key=case p_service when 'pro' then 'min_seats_pro' else 'min_seats_partage' end;
  if p_seats_offered<coalesce(min_required,1) then raise exception 'Le nombre de places doit atteindre le minimum du service.'; end if;
  select * into v from public.vehicles where driver_id=actor order by created_at desc limit 1 for share;
  if not found or v.seats < p_seats_offered then raise exception 'Le véhicule ne dispose pas d’assez de places.'; end if;
  select * into pt from public.pickup_points where id=p_origin_point_id and active for share;
  if not found then raise exception 'Point de rendez-vous indisponible.'; end if;
  if p_destination_city is null or p_destination_city not in ('Douala','Yaoundé') or p_destination_city=pt.city then raise exception 'Ville d’arrivée invalide.'; end if;
  if p_depart_at is null or p_depart_at <= now() then raise exception 'Le départ doit être dans le futur.'; end if;
  if p_service='pro' then
    select (value #>> '{}')::integer into cfg from public.config where key='price_per_seat_pro';
    if cfg is null or cfg <= 0 then raise exception 'Le tarif Combi Pro n’est pas configuré.'; end if;
  else
    if p_price is null or p_price<=0 then raise exception 'Le prix doit être supérieur à zéro.'; end if;
    select (value #>> '{}')::integer into cfg from public.config where key='partage_price_min';
    if cfg is null or cfg <= 0 then raise exception 'La limite basse Combi Partage n’est pas configurée.'; end if;
    if p_price < cfg then raise exception 'Le prix est inférieur au minimum autorisé.'; end if;
    select (value #>> '{}')::integer into cfg from public.config where key='partage_price_max';
    if cfg is null or p_price > cfg then raise exception 'Le prix dépasse le maximum autorisé.'; end if;
  end if;
  insert into public.trips(driver_id,vehicle_id,service,origin_point_id,destination_city,depart_at,seats_total,price_per_seat)
  values(actor,v.id,p_service,p_origin_point_id,p_destination_city,p_depart_at,p_seats_offered,case when p_service='pro' then cfg else p_price end)
  returning * into result;
  return result;
end $$;

create or replace function public.accept_request(p_request_id uuid,p_trip_id uuid) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); r public.requests%rowtype; t public.trips%rowtype; threshold integer; result public.requests%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  if not exists(select 1 from public.driver_profiles d where d.user_id=actor and d.verification_status='valide') then raise exception 'Compte conducteur non vérifié.'; end if;
  select * into r from public.requests where id=p_request_id for update;
  if not found or r.status <> 'en_attente' then raise exception 'Demande indisponible.'; end if;
  select * into t from public.trips where id=p_trip_id and driver_id=actor for update;
  if not found then raise exception 'Ce départ ne vous appartient pas.'; end if;
  if t.status not in ('ouvert','confirme') or t.depart_at<=now() or t.service='cargo' then raise exception 'Ce départ ne peut plus accepter de demandes.'; end if;
  if r.trip_id is not null and r.trip_id<>t.id then raise exception 'Cette demande est déjà liée à un autre départ.'; end if;
  if r.origin_point_id<>t.origin_point_id or r.destination_city<>t.destination_city or r.depart_at::date<>t.depart_at::date then raise exception 'Cette demande ne correspond pas à ce départ.'; end if;
  if t.seats_total-t.seats_taken<r.seats then raise exception 'Il ne reste pas assez de places.'; end if;
  update public.trips set seats_taken=seats_taken+r.seats,updated_at=now() where id=t.id returning * into t;
  update public.requests set trip_id=t.id,status='confirmee',price_per_seat=t.price_per_seat,updated_at=now() where id=r.id returning * into result;
  select coalesce((value #>> '{}')::integer,1) into threshold from public.config where key=case t.service when 'pro' then 'min_seats_pro' else 'min_seats_partage' end;
  if t.seats_taken>=coalesce(threshold,1) then
    update public.trips set status='confirme',updated_at=now() where id=t.id and status='ouvert';
    if found then
      insert into public.notifications(user_id,title,body,data)
        select passenger_id,'Départ confirmé','Le départ est confirmé. Vous pouvez procéder au paiement.',jsonb_build_object('request_id',id,'trip_id',t.id)
        from public.requests where trip_id=t.id and status='confirmee';
    end if;
  end if;
  return result;
end $$;

create or replace function public.decline_request(p_request_id uuid) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); r public.requests%rowtype; result public.requests%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  if not exists(select 1 from public.driver_profiles d where d.user_id=actor and d.verification_status='valide') then raise exception 'Compte conducteur non vérifié.'; end if;
  select * into r from public.requests where id=p_request_id for update;
  if not found or r.status<>'en_attente' then raise exception 'Demande indisponible.'; end if;
  if r.trip_id is not null and not exists(select 1 from public.trips where id=r.trip_id and driver_id=actor) then raise exception 'Cette demande ne vous appartient pas.'; end if;
  update public.requests set status='annulee',updated_at=now() where id=r.id returning * into result;
  insert into public.notifications(user_id,title,body,data) values(r.passenger_id,'Demande non retenue','Le conducteur ne peut pas prendre en charge cette demande.',jsonb_build_object('request_id',r.id));
  return result;
end $$;

create or replace function public.driver_arrived(p_trip_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); t public.trips%rowtype; was_arrived boolean;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  select * into t from public.trips where id=p_trip_id and driver_id=actor for update;
  if not found or t.status not in ('ouvert','confirme') then raise exception 'Départ introuvable ou non modifiable.'; end if;
  was_arrived:=t.driver_arrived_at is not null;
  update public.trips set driver_arrived_at=coalesce(driver_arrived_at,now()),updated_at=now()
    where id=p_trip_id and driver_id=actor returning * into t;
  if not was_arrived then
    insert into public.notifications(user_id,title,body,data)
      select passenger_id,'Conducteur arrivé','Votre conducteur est arrivé au point de rendez-vous.',jsonb_build_object('trip_id',t.id,'request_id',id)
      from public.requests where trip_id=t.id and status in ('confirmee','payee');
  end if;
end $$;

create or replace function public.validate_boarding(p_trip_id uuid,p_code text)
returns table(passenger_first_name text,seats integer)
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); bc public.boarding_codes%rowtype; r public.requests%rowtype; t public.trips%rowtype; nm text;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  if p_code !~ '^[0-9]{6}$' then raise exception 'Le code doit contenir six chiffres.'; end if;
  select * into t from public.trips where id=p_trip_id and driver_id=actor for share;
  if not found then raise exception 'Ce départ ne vous appartient pas.'; end if;
  if t.status not in ('confirme','en_cours') then raise exception 'Le départ doit être confirmé avant l’embarquement.'; end if;
  select * into bc from public.boarding_codes where trip_id=p_trip_id and code=p_code for update;
  if not found then raise exception 'Code incorrect.'; end if;
  if bc.validated_at is not null then raise exception 'Ce code a déjà été validé.'; end if;
  select * into r from public.requests where id=bc.request_id and trip_id=p_trip_id for update;
  if not found or r.status<>'payee' or not exists(select 1 from public.payments where request_id=r.id and status='paye' and paid_at is not null) then raise exception 'Paiement non confirmé.'; end if;
  update public.boarding_codes set validated_at=now(),validated_by=actor,updated_at=now() where id=bc.id;
  select coalesce(nullif(split_part(full_name,' ',1),''),'Voyageur') into nm from public.profiles where id=r.passenger_id;
  return query select nm,r.seats;
end $$;

create or replace function public.start_trip(p_trip_id uuid) returns public.trips
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); t public.trips%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  select * into t from public.trips where id=p_trip_id and driver_id=actor for update;
  if not found then raise exception 'Ce départ ne vous appartient pas.'; end if;
  if t.status<>'confirme' or not exists(select 1 from public.boarding_codes where trip_id=t.id and validated_at is not null) then raise exception 'Validez au moins un passager avant de démarrer.'; end if;
  update public.trips set status='en_cours',updated_at=now() where id=t.id returning * into t;
  update public.requests set status='en_cours',updated_at=now() where trip_id=t.id and id in(select request_id from public.boarding_codes where trip_id=t.id and validated_at is not null);
  return t;
end $$;

create or replace function public.complete_trip(p_trip_id uuid) returns public.trips
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); t public.trips%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  update public.trips set status='termine',updated_at=now() where id=p_trip_id and driver_id=actor and status='en_cours' returning * into t;
  if not found then raise exception 'Ce départ ne peut pas être terminé.'; end if;
  update public.requests set status='terminee',updated_at=now() where trip_id=t.id and status in ('payee','en_cours','confirmee');
  return t;
end $$;

create or replace function public.cancel_trip(p_trip_id uuid) returns public.trips
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); t public.trips%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  update public.trips set status='annule',cancellation_reason='driver_cancelled',seats_taken=0,updated_at=now()
    where id=p_trip_id and driver_id=actor and status in ('ouvert','confirme') and depart_at>now() returning * into t;
  if not found then raise exception 'Ce départ ne peut pas être annulé.'; end if;
  with changed as (update public.requests set status='annulee',updated_at=now() where trip_id=t.id and status in ('confirmee','payee') returning passenger_id,id)
  insert into public.notifications(user_id,title,body,data)
    select passenger_id,'Départ annulé','Le conducteur a annulé ce départ. Contactez l’équipe pour obtenir de l’aide sur un paiement éventuel.',jsonb_build_object('trip_id',t.id,'request_id',id) from changed;
  return t;
end $$;

-- Called only by the scheduled database job; it has no client execute grant.
create or replace function public.cancel_unfilled_trips() returns integer
language plpgsql security definer set search_path = '' as $$
declare t public.trips%rowtype; threshold integer; cutoff numeric; cancelled integer:=0;
begin
  if auth.uid() is not null then raise exception 'Ce traitement est réservé au planificateur serveur.'; end if;
  select coalesce((value #>> '{}')::numeric,2) into cutoff from public.config where key='cancel_hours_before';
  for t in select * from public.trips where status='ouvert' and depart_at<=now()+make_interval(hours=>coalesce(cutoff,2)::integer) and depart_at>now() for update skip locked loop
    select coalesce((value #>> '{}')::integer,1) into threshold from public.config where key=case t.service when 'pro' then 'min_seats_pro' else 'min_seats_partage' end;
    if t.seats_taken<coalesce(threshold,1) then
      update public.trips set status='annule',cancellation_reason='minimum_not_reached',seats_taken=0,updated_at=now() where id=t.id;
      with changed as (update public.requests set status='annulee',updated_at=now() where trip_id=t.id and status in ('confirmee','payee') returning passenger_id,id)
      insert into public.notifications(user_id,title,body,data)
        select passenger_id,'Départ annulé','Le nombre minimum de places n’a pas été atteint. Le départ est annulé.',jsonb_build_object('trip_id',t.id,'request_id',id) from changed;
      cancelled:=cancelled+1;
    end if;
  end loop;
  return cancelled;
end $$;

-- Safe driver read models: no passenger phone or document fields are exposed.
create or replace function public.driver_requests_feed(p_driver_lat double precision,p_driver_lng double precision,p_radius_meters double precision)
returns table(request_id uuid,passenger_first_name text,point_id uuid,point_name text,city text,latitude double precision,longitude double precision,destination_city text,seats integer,depart_at timestamptz,distance_meters double precision,trip_id uuid,price_per_seat integer)
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); loc extensions.geography;
begin
  if actor is null or not exists(select 1 from public.driver_profiles where user_id=actor and verification_status='valide' and is_online) then raise exception 'Accès réservé aux conducteurs vérifiés et en ligne.'; end if;
  if p_driver_lat is null or p_driver_lng is null or p_radius_meters is null or p_driver_lat not between -90 and 90 or p_driver_lng not between -180 and 180 or p_radius_meters not between 1 and 100000 then raise exception 'Position invalide.'; end if;
  loc:=extensions.st_setsrid(extensions.st_makepoint(p_driver_lng,p_driver_lat),4326)::extensions.geography;
  return query select r.id,coalesce(nullif(split_part(p.full_name,' ',1),''),'Voyageur'),pp.id,pp.name,pp.city,extensions.st_y(pp.location::extensions.geometry),extensions.st_x(pp.location::extensions.geometry),r.destination_city,r.seats,r.depart_at,extensions.st_distance(pp.location,loc),r.trip_id,coalesce(t.price_per_seat,r.price_per_seat)
    from public.requests r join public.profiles p on p.id=r.passenger_id join public.pickup_points pp on pp.id=r.origin_point_id left join public.trips t on t.id=r.trip_id
    where r.status='en_attente' and r.depart_at>now() and pp.active and (r.trip_id is null or t.driver_id=actor and t.status in ('ouvert','confirme'))
      and extensions.st_dwithin(pp.location,loc,p_radius_meters) order by extensions.st_distance(pp.location,loc),r.depart_at;
end $$;

create or replace function public.get_driver_trips(p_past boolean default false)
returns table(id uuid,service public.service_type,origin_point_id uuid,point_name text,city text,destination_city text,depart_at timestamptz,seats_total integer,seats_taken integer,price_per_seat integer,status public.trip_status,cancellation_reason text,passenger_count integer,driver_arrived_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
 return query select t.id,t.service,t.origin_point_id,p.name,p.city,t.destination_city,t.depart_at,t.seats_total,t.seats_taken,t.price_per_seat,t.status,t.cancellation_reason,coalesce(sum(r.seats),0)::integer,t.driver_arrived_at
 from public.trips t join public.pickup_points p on p.id=t.origin_point_id left join public.requests r on r.trip_id=t.id and r.status in ('confirmee','payee','en_cours','terminee')
 where t.driver_id=auth.uid() and (case when p_past then (t.depart_at<=now() and t.status<>'en_cours') or t.status in ('termine','annule') else (t.depart_at>now() and t.status in ('ouvert','confirme')) or t.status='en_cours' end)
 group by t.id,p.id order by t.depart_at asc;
end $$;

create or replace function public.get_driver_trip_passengers(p_trip_id uuid)
returns table(request_id uuid,passenger_first_name text,seats integer,request_status public.request_status,paid boolean,boarded boolean,phone text)
language plpgsql stable security definer set search_path = '' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.trips where id=p_trip_id and driver_id=auth.uid()) then raise exception 'Ce départ ne vous appartient pas.'; end if;
 return query select r.id,coalesce(nullif(split_part(p.full_name,' ',1),''),'Voyageur'),r.seats,r.status,
 exists(select 1 from public.payments py where py.request_id=r.id and py.status='paye' and py.paid_at is not null),
 exists(select 1 from public.boarding_codes bc where bc.request_id=r.id and bc.validated_at is not null),
 case when exists(select 1 from public.payments py where py.request_id=r.id and py.status='paye' and py.paid_at is not null) then p.phone else null end
 from public.requests r join public.profiles p on p.id=r.passenger_id where r.trip_id=p_trip_id and r.status in ('confirmee','payee','en_cours','terminee') order by r.created_at;
end $$;

create or replace function public.passenger_trip_state(p_request_id uuid)
returns table(trip_status public.trip_status,cancellation_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'Connexion requise.'; end if;
 return query select t.status,t.cancellation_reason from public.requests r join public.trips t on t.id=r.trip_id where r.id=p_request_id and r.passenger_id=auth.uid();
end $$;

revoke all on function public.driver_publish_trip(public.service_type,uuid,text,timestamptz,integer,integer) from public,anon;
revoke all on function public.accept_request(uuid,uuid) from public,anon;
revoke all on function public.decline_request(uuid) from public,anon;
revoke all on function public.driver_arrived(uuid) from public,anon;
revoke all on function public.validate_boarding(uuid,text) from public,anon;
revoke all on function public.start_trip(uuid) from public,anon;
revoke all on function public.complete_trip(uuid) from public,anon;
revoke all on function public.cancel_trip(uuid) from public,anon;
revoke all on function public.cancel_unfilled_trips() from public,anon,authenticated;
revoke all on function public.driver_requests_feed(double precision,double precision,double precision) from public,anon;
revoke all on function public.get_driver_trips(boolean) from public,anon;
revoke all on function public.get_driver_trip_passengers(uuid) from public,anon;
revoke all on function public.passenger_trip_state(uuid) from public,anon;
grant execute on function public.driver_publish_trip(public.service_type,uuid,text,timestamptz,integer,integer) to authenticated;
grant execute on function public.accept_request(uuid,uuid),public.decline_request(uuid),public.driver_arrived(uuid),public.validate_boarding(uuid,text),public.start_trip(uuid),public.complete_trip(uuid),public.cancel_trip(uuid) to authenticated;
grant execute on function public.driver_requests_feed(double precision,double precision,double precision),public.get_driver_trips(boolean),public.get_driver_trip_passengers(uuid),public.passenger_trip_state(uuid) to authenticated;
grant execute on function public.cancel_unfilled_trips() to service_role;

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='trips') then alter publication supabase_realtime add table public.trips; end if;
 end if;
end $$;

-- Supabase projects support pg_cron. This hourly task uses only the locked, private worker above.
do $$ begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') then
  execute 'create extension if not exists pg_cron';
  if not exists(select 1 from cron.job where jobname='mon-combi-cancel-unfilled-trips') then
   perform cron.schedule('mon-combi-cancel-unfilled-trips','0 * * * *','select public.cancel_unfilled_trips();');
  end if;
 end if;
exception when insufficient_privilege or undefined_table or invalid_schema_name then
  raise notice 'pg_cron is not enabled or permitted; configure a Supabase scheduled Edge Function to call cancel_unfilled_trips as service_role.';
end $$;
