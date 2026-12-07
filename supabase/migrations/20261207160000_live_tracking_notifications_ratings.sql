-- Step 10: trip-scoped live locations, private notification writes, push support and ratings.
alter table public.trips add column if not exists driver_tracking_started_at timestamptz;

-- Clients cannot forge notification content or mark other users' rows read directly.
revoke insert, update, delete on public.notifications from authenticated;
drop policy if exists notifications_owner_insert on public.notifications;
drop policy if exists notifications_owner_update on public.notifications;
drop policy if exists notifications_owner_delete on public.notifications;

-- Location writes must pass through the trip-scoped RPC, never direct table writes.
revoke insert, update, delete on public.driver_locations from authenticated;
drop policy if exists driver_locations_select_paid_passenger on public.driver_locations;
create or replace function private.can_read_live_driver_location(p_trip_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1
    from public.trips t
    join public.driver_profiles dp on dp.user_id=t.driver_id and dp.is_online and dp.verification_status='valide'
    join public.requests r on r.trip_id=t.id and r.passenger_id=(select auth.uid()) and r.status in ('payee','en_cours')
    join public.payments pay on pay.request_id=r.id and pay.status='paye' and pay.paid_at is not null
    where t.id=p_trip_id and t.status in ('ouvert','confirme','en_cours')
      and t.driver_tracking_started_at is not null
  );
$$;
revoke all on function private.can_read_live_driver_location(uuid) from public, anon;
grant execute on function private.can_read_live_driver_location(uuid) to authenticated;
create policy driver_locations_select_paid_passenger on public.driver_locations for select to authenticated
  using ((select private.can_read_live_driver_location(trip_id)));

create or replace function public.mark_notification_read(p_notification_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  update public.notifications set read_at=coalesce(read_at,now()), updated_at=now()
    where id=p_notification_id and user_id=auth.uid();
end $$;
revoke all on function public.mark_notification_read(uuid) from public, anon;
grant execute on function public.mark_notification_read(uuid) to authenticated;

create or replace function public.start_driver_tracking(p_trip_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); started timestamptz;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  update public.trips t set driver_tracking_started_at=coalesce(t.driver_tracking_started_at,now()),updated_at=now()
   where t.id=p_trip_id and t.driver_id=actor and t.status in ('ouvert','confirme','en_cours')
   and exists(select 1 from public.driver_profiles d where d.user_id=actor and d.verification_status='valide' and d.is_online)
   returning t.driver_tracking_started_at into started;
  if started is null then raise exception 'Le suivi est disponible uniquement pour votre trajet actif, lorsque votre compte est vérifié et en ligne.'; end if;
  return started;
end $$;
revoke all on function public.start_driver_tracking(uuid) from public, anon;
grant execute on function public.start_driver_tracking(uuid) to authenticated;

create or replace function public.publish_driver_location(p_trip_id uuid,p_latitude double precision,p_longitude double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then raise exception 'Position invalide.'; end if;
  if not exists(select 1 from public.trips t join public.driver_profiles d on d.user_id=t.driver_id
    where t.id=p_trip_id and t.driver_id=actor and t.status in ('ouvert','confirme','en_cours')
      and t.driver_tracking_started_at is not null and d.is_online and d.verification_status='valide') then
    raise exception 'Le suivi de ce trajet est terminé ou indisponible.';
  end if;
  insert into public.driver_locations(driver_id,trip_id,location,created_at,updated_at)
  values(actor,p_trip_id,extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326)::extensions.geography,now(),now())
  on conflict(driver_id,trip_id) do update set location=excluded.location,created_at=now(),updated_at=now();
end $$;
revoke all on function public.publish_driver_location(uuid,double precision,double precision) from public, anon;
grant execute on function public.publish_driver_location(uuid,double precision,double precision) to authenticated;

-- Paid passengers can fetch only the vehicle and arrival fields for their own paid trip.
create or replace function public.get_paid_trip_driver_info(p_request_id uuid)
returns table(driver_id uuid,driver_name text,rating_avg numeric,rating_count integer,vehicle_model text,vehicle_color text,vehicle_plate text,driver_arrived_at timestamptz,trip_status public.trip_status)
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
  return query select t.driver_id,p.full_name,dp.rating_avg,dp.rating_count,v.model,v.color,v.plate,t.driver_arrived_at,t.status
   from public.requests r join public.trips t on t.id=r.trip_id
   join public.profiles p on p.id=t.driver_id join public.driver_profiles dp on dp.user_id=t.driver_id
   left join public.vehicles v on v.driver_id=t.driver_id
   where r.id=p_request_id and r.passenger_id=actor and r.status in ('payee','en_cours','terminee')
   and exists(select 1 from public.payments pay where pay.request_id=r.id and pay.status='paye' and pay.paid_at is not null);
end $$;
revoke all on function public.get_paid_trip_driver_info(uuid) from public, anon;
grant execute on function public.get_paid_trip_driver_info(uuid) to authenticated;

create or replace function public.get_paid_driver_location(p_trip_id uuid)
returns table(latitude double precision,longitude double precision,updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
 return query select extensions.st_y(dl.location::extensions.geometry),extensions.st_x(dl.location::extensions.geometry),dl.updated_at
 from public.driver_locations dl
 where dl.trip_id=p_trip_id and private.can_read_live_driver_location(p_trip_id);
end $$;
revoke all on function public.get_paid_driver_location(uuid) from public, anon;
grant execute on function public.get_paid_driver_location(uuid) to authenticated;

-- A rating is available only for a paid request on a completed trip.
create or replace function private.rateable_user_ids(p_trip_id uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select case when t.driver_id=(select auth.uid()) then r.passenger_id else t.driver_id end
  from public.trips t
  join public.requests r on r.trip_id=t.id and r.status='terminee'
  where t.id=p_trip_id and t.status='termine'
    and (t.driver_id=(select auth.uid()) or r.passenger_id=(select auth.uid()))
    and exists (
      select 1 from public.payments pay
      where pay.request_id=r.id and pay.status='paye' and pay.paid_at is not null
    );
$$;
revoke all on function private.rateable_user_ids(uuid) from public, anon;
grant execute on function private.rateable_user_ids(uuid) to authenticated;

create or replace function public.get_my_rating_targets()
returns table(trip_id uuid,to_user_id uuid,display_name text)
language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
 return query
 select t.id,other.id,other.full_name from public.trips t
 join public.requests r on r.trip_id=t.id and r.status='terminee'
 join public.profiles other on other.id=case when t.driver_id=actor then r.passenger_id else t.driver_id end
 where t.status='termine' and (t.driver_id=actor or r.passenger_id=actor)
 and exists(select 1 from public.payments pay where pay.request_id=r.id and pay.status='paye' and pay.paid_at is not null)
 and not exists(select 1 from public.ratings x where x.trip_id=t.id and x.from_user_id=actor and x.to_user_id=other.id);
end $$;
revoke all on function public.get_my_rating_targets() from public, anon;
grant execute on function public.get_my_rating_targets() to authenticated;

create or replace function public.submit_rating(p_trip_id uuid,p_to_user uuid,p_stars integer,p_comment text default null)
returns public.ratings language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); result public.ratings%rowtype;
begin
 if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
 if p_stars is null or p_stars not between 1 and 5 then raise exception 'La note doit être comprise entre 1 et 5.'; end if;
 if p_comment is not null and length(trim(p_comment))>1000 then raise exception 'Le commentaire est trop long.'; end if;
 if p_to_user=actor or not exists(select 1 from private.rateable_user_ids(p_trip_id) allowed where allowed=p_to_user) then raise exception 'Seuls les participants d’un trajet terminé peuvent se noter.'; end if;
 insert into public.ratings(trip_id,from_user_id,to_user_id,stars,comment)
 values(p_trip_id,actor,p_to_user,p_stars,nullif(trim(p_comment),'')) returning * into result;
 return result;
exception when unique_violation then raise exception 'Vous avez déjà évalué cette personne pour ce trajet.';
end $$;
revoke all on function public.submit_rating(uuid,uuid,integer,text) from public, anon;
grant execute on function public.submit_rating(uuid,uuid,integer,text) to authenticated;

create or replace function public.update_driver_rating_average()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if new.to_user_id is not null then
   update public.driver_profiles d set
     rating_avg=coalesce((select avg(r.stars)::numeric(3,2) from public.ratings r where r.to_user_id=new.to_user_id),0),
     rating_count=(select count(*)::integer from public.ratings r where r.to_user_id=new.to_user_id),updated_at=now()
   where d.user_id=new.to_user_id;
 end if;
 return new;
end $$;
create trigger ratings_update_driver_average after insert on public.ratings for each row execute function public.update_driver_rating_average();

-- Server-side French notification events. Webhook delivery is separately configured in Supabase.
create or replace function public.notify_step10_events()
returns trigger language plpgsql security definer set search_path = '' as $$
declare passenger_id uuid; route text;
begin
 if tg_table_name='requests' and tg_op='UPDATE' and old.status='en_attente' and new.status='confirmee' then
   insert into public.notifications(user_id,title,body,data) values(new.passenger_id,'Demande acceptée','Le conducteur a accepté votre demande.',jsonb_build_object('event','request_accepted','route','/passenger/point','request_id',new.id));
 elsif tg_table_name='payments' and tg_op in ('INSERT','UPDATE') and new.status='paye' and new.paid_at is not null and (tg_op='INSERT' or old.paid_at is null) then
   select r.passenger_id into passenger_id from public.requests r where r.id=new.request_id;
   insert into public.notifications(user_id,title,body,data) values(passenger_id,'Paiement confirmé','Votre paiement est confirmé. Le trajet est prêt à être suivi.',jsonb_build_object('event','payment_confirmed','route','/passenger/point','request_id',new.request_id));
 elsif tg_table_name='requests' and tg_op='UPDATE' and old.status='payee' and new.status='en_cours' then
   insert into public.notifications(user_id,title,body,data) values(new.passenger_id,'Trajet démarré','Votre conducteur a démarré le trajet.',jsonb_build_object('event','trip_started','route','/passenger/point','request_id',new.id));
 elsif tg_table_name='driver_profiles' and tg_op='UPDATE' and old.verification_status is distinct from new.verification_status and new.verification_status in ('valide','refuse') then
   insert into public.notifications(user_id,title,body,data) values(new.user_id,case new.verification_status when 'valide' then 'Compte vérifié' else 'Vérification à corriger' end,case new.verification_status when 'valide' then 'Votre compte conducteur a été vérifié.' else coalesce(new.rejection_reason,'Votre dossier doit être corrigé.') end,jsonb_build_object('event','verification_'||new.verification_status,'route','/driver/verification'));
 end if;
 return new;
end $$;
create trigger step10_request_notifications after update of status on public.requests for each row execute function public.notify_step10_events();
create trigger step10_payment_notifications after insert or update of status,paid_at on public.payments for each row execute function public.notify_step10_events();
create trigger step10_verification_notifications after update of verification_status on public.driver_profiles for each row execute function public.notify_step10_events();

-- Retain only a day of precise location. Supabase projects with pg_cron schedule this automatically.
create or replace function public.purge_old_driver_locations()
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
 if auth.uid() is not null then raise exception 'Fonction réservée au planificateur serveur.'; end if;
 delete from public.driver_locations where updated_at < now()-interval '24 hours';
 get diagnostics removed=row_count;
 return removed;
end $$;
revoke all on function public.purge_old_driver_locations() from public, anon, authenticated;
grant execute on function public.purge_old_driver_locations() to service_role;
do $$ begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') then
   execute 'create extension if not exists pg_cron';
 end if;
 if exists(select 1 from pg_extension where extname='pg_cron') then
   perform cron.unschedule(jobid) from cron.job where jobname='purge-driver-locations-24h';
   perform cron.schedule('purge-driver-locations-24h','15 * * * *','select public.purge_old_driver_locations();');
 else
   raise notice 'pg_cron is unavailable; schedule public.purge_old_driver_locations() hourly with service_role.';
 end if;
exception when undefined_table or undefined_function or insufficient_privilege then
   raise notice 'Unable to configure pg_cron; schedule public.purge_old_driver_locations() hourly with service_role.';
end $$;

-- Online presence is a one-time, short-lived snapshot used only for nearby-request alerts.
-- It is not a background location feed and expires after 15 minutes.
create table public.driver_presence (
 driver_id uuid primary key references public.profiles(id) on delete cascade,
 location extensions.geography(Point,4326) not null,
 updated_at timestamptz not null default now()
);
alter table public.driver_presence enable row level security;
revoke all on public.driver_presence from anon,authenticated;
create or replace function public.set_driver_presence(p_latitude double precision,p_longitude double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
 if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then raise exception 'Position invalide.'; end if;
 if not exists(select 1 from public.driver_profiles d where d.user_id=actor and d.is_online and d.verification_status='valide') then raise exception 'Activez votre disponibilité pour recevoir des demandes.'; end if;
 insert into public.driver_presence(driver_id,location,updated_at) values(actor,extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326)::extensions.geography,now())
 on conflict(driver_id) do update set location=excluded.location,updated_at=now();
end $$;
create or replace function public.clear_driver_presence()
returns void language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'Connexion requise.' using errcode='28000'; end if;
 delete from public.driver_presence where driver_id=auth.uid();
end $$;
revoke all on function public.set_driver_presence(double precision,double precision) from public,anon;
revoke all on function public.clear_driver_presence() from public,anon;
grant execute on function public.set_driver_presence(double precision,double precision) to authenticated;
grant execute on function public.clear_driver_presence() to authenticated;

create or replace function public.notify_nearby_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pickup extensions.geography; radius_m integer;
begin
 if new.status<>'en_attente' or new.depart_at<=now() then return new; end if;
 select p.location into pickup from public.pickup_points p where p.id=new.origin_point_id and p.active;
 select coalesce((c.value #>> '{}')::integer,5000) into radius_m from public.config c where c.key='nearby_request_radius_m';
 radius_m:=coalesce(radius_m,5000);
 insert into public.notifications(user_id,title,body,data)
 select d.user_id,'Nouvelle demande à proximité','Une demande de trajet est disponible près de vous.',jsonb_build_object('event','nearby_request','driver_id',d.user_id,'request_id',new.id,'route','/driver')
 from public.driver_profiles d join public.driver_presence pos on pos.driver_id=d.user_id
 where d.is_online and d.verification_status='valide' and pos.updated_at>now()-interval '15 minutes'
 and extensions.st_dwithin(pos.location,pickup,radius_m)
 and not exists(select 1 from public.notifications n where n.user_id=d.user_id and n.data->>'event'='nearby_request' and n.created_at>now()-interval '5 minutes');
 return new;
end $$;
create trigger requests_notify_nearby after insert on public.requests for each row execute function public.notify_nearby_request();

create or replace function public.stop_driver_location_on_trip_end()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if new.status in ('termine','annule') then
   delete from public.driver_locations where trip_id=new.id;
 end if;
 return new;
end $$;
create trigger trips_stop_tracking_after_end
after update of status on public.trips
for each row when (new.status in ('termine','annule') and old.status is distinct from new.status)
execute function public.stop_driver_location_on_trip_end();

create or replace function public.clear_driver_location_when_offline()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if old.is_online and not new.is_online then
   delete from public.driver_locations where driver_id=new.user_id;
   delete from public.driver_presence where driver_id=new.user_id;
 end if;
 return new;
end $$;
create trigger driver_profiles_clear_location_offline
after update of is_online on public.driver_profiles
for each row execute function public.clear_driver_location_when_offline();

-- Old business actions still insert notifications; enrich their destination without changing them.
create or replace function public.set_notification_route()
returns trigger language plpgsql set search_path = '' as $$
begin
 if not (new.data ? 'route') then
   new.data:=new.data||jsonb_build_object('route',case
     when new.data ? 'request_id' or new.title in ('Conducteur arrivé','Départ confirmé','Départ annulé','Demande acceptée','Paiement confirmé','Trajet démarré') then '/passenger/point'
     when new.title in ('Compte vérifié','Vérification à corriger') then '/driver/verification'
     when new.data ? 'trip_id' then '/driver'
     else '/notifications' end);
 end if;
 return new;
end $$;
create trigger notifications_step10_route before insert on public.notifications for each row execute function public.set_notification_route();

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
   and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='driver_locations') then
   alter publication supabase_realtime add table public.driver_locations;
 end if;
end $$;
