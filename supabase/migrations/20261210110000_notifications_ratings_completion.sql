alter table public.ratings
  add column request_id uuid references public.requests(id) on delete cascade,
  add column tags text[] not null default '{}';

update public.ratings rating
set request_id = (
  select request_row.id
  from public.requests request_row
  where request_row.trip_id = rating.trip_id
    and request_row.passenger_id = rating.from_user_id
  order by request_row.created_at
  limit 1
)
where rating.request_id is null
  and exists (
    select 1 from public.requests request_row
    where request_row.trip_id = rating.trip_id
      and request_row.passenger_id = rating.from_user_id
  );

alter table public.ratings
  drop constraint if exists ratings_trip_id_from_user_id_to_user_id_key,
  add constraint ratings_tags_allowed check (
    cardinality(tags) <= 4
    and tags <@ array['ponctuel', 'conduite_agreable', 'vehicule_propre', 'courtois']::text[]
  ),
  add constraint ratings_comment_length check (comment is null or length(comment) <= 500) not valid;
create unique index ratings_one_per_request_idx on public.ratings(request_id) where request_id is not null;
revoke insert, update, delete on public.ratings from authenticated;
drop policy if exists ratings_insert_after_completed_trip on public.ratings;

alter table public.payments add column if not exists reminder_sent_at timestamptz;
alter table public.trips add column if not exists departure_reminder_sent_at timestamptz;

create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  requests boolean not null default false,
  trips boolean not null default false,
  payments boolean not null default false,
  news boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
grant select, insert, update on public.notification_preferences to authenticated;
revoke delete on public.notification_preferences from authenticated;
create policy notification_preferences_owner_select on public.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_preferences_owner_insert on public.notification_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_preferences_owner_update on public.notification_preferences
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare changed integer;
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  update public.notifications
    set read_at = now(), updated_at = now()
    where user_id = auth.uid() and read_at is null;
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

create or replace function public.set_notification_metadata()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  event_name text := new.data ->> 'event';
  notification_category text := new.data ->> 'category';
  rejection_reason text;
begin
  if event_name is null then
    event_name := case
      when new.title = 'Demande non retenue' then 'request_declined'
      when new.title = 'Départ annulé' and new.body ilike '%minimum%' then 'trip_cancelled_minimum'
      when new.title = 'Départ annulé' then 'trip_cancelled'
      when new.title = 'Demande acceptée' then 'request_accepted'
      when new.title = 'Paiement confirmé' then 'payment_confirmed'
      when new.title = 'Trajet démarré' then 'trip_started'
      when new.title = 'Compte vérifié' then 'verification_valide'
      when new.title = 'Vérification à corriger' then 'verification_refuse'
      when new.title = 'Conducteur arrivé' then 'driver_arrived'
      else null
    end;
  end if;
  if event_name = 'payment_confirmed' and new.data ? 'trip_id' then
    event_name := 'passenger_payment_confirmed';
  end if;

  if notification_category is null then
    notification_category := case
      when event_name like 'request_%' or event_name = 'nearby_request' then 'requests'
      when event_name like 'payment_%' or event_name = 'boarding_code_ready' then 'payments'
      when event_name like 'trip_%' or event_name = 'driver_arrived' then 'trips'
      when event_name in ('verification_valide', 'verification_refuse', 'service_change_decision', 'new_review') then 'news'
      when new.title ilike '%paiement%' or new.title ilike '%remboursement%' then 'payments'
      when new.data ? 'trip_id' or new.title ilike '%départ%' or new.title ilike '%trajet%' then 'trips'
      when new.title ilike '%demande%' or new.title ilike '%conducteur%' then 'requests'
      else 'news'
    end;
  end if;

  new.data := new.data || jsonb_build_object('category', notification_category);
  if event_name is not null then
    new.data := new.data || jsonb_build_object('event', event_name);
  end if;
  if event_name = 'verification_refuse' and not (new.data ? 'reason') then
    select driver_profile.rejection_reason into rejection_reason
    from public.driver_profiles driver_profile
    where driver_profile.user_id = new.user_id;
    if rejection_reason is not null then
      new.data := new.data || jsonb_build_object('reason', rejection_reason);
    end if;
  end if;
  return new;
end;
$$;
create trigger notifications_metadata before insert on public.notifications
  for each row execute function public.set_notification_metadata();

create or replace function public.notify_cancelled_request_driver()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status in ('confirmee', 'payee', 'en_cours')
    and new.status = 'annulee'
    and old.trip_id is not null then
    insert into public.notifications(user_id, title, body, data)
    select trip_row.driver_id, 'Demande annulée', 'Un passager a annulé sa demande de trajet.',
      jsonb_build_object(
        'event', 'request_cancelled',
        'route', '/driver',
        'request_id', new.id,
        'trip_id', old.trip_id
      )
    from public.trips trip_row
    where trip_row.id = old.trip_id;
  end if;
  return new;
end;
$$;
create trigger requests_notify_driver_cancellation after update of status on public.requests
  for each row when (new.status = 'annulee' and old.status is distinct from new.status)
  execute function public.notify_cancelled_request_driver();

create or replace function public.notify_completed_trip_passengers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'termine' and old.status is distinct from new.status then
    insert into public.notifications(user_id, title, body, data)
    select request_row.passenger_id, 'Évaluez votre conducteur', 'Votre trajet est terminé. Partagez votre avis sur le conducteur.',
      jsonb_build_object('event', 'trip_completed', 'route', '/request/' || request_row.id, 'request_id', request_row.id, 'trip_id', new.id)
    from public.requests request_row
    where request_row.trip_id = new.id
      and request_row.status in ('payee', 'en_cours', 'confirmee')
      and exists (
        select 1 from public.payments payment
        where payment.request_id = request_row.id and payment.status = 'paye' and payment.paid_at is not null
      );
  end if;
  return new;
end;
$$;
create trigger trips_notify_completed_passengers after update of status on public.trips
  for each row when (new.status = 'termine' and old.status is distinct from new.status)
  execute function public.notify_completed_trip_passengers();

create or replace function public.notify_boarding_code_ready()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications(user_id, title, body, data)
  select request_row.passenger_id, 'Code d’embarquement disponible', 'Votre code d’embarquement est prêt dans le détail de votre demande.',
    jsonb_build_object('event', 'boarding_code_ready', 'route', '/request/' || request_row.id, 'request_id', request_row.id, 'trip_id', new.trip_id)
  from public.requests request_row
  where request_row.id = new.request_id;
  return new;
end;
$$;
create trigger boarding_codes_notify_ready after insert on public.boarding_codes
  for each row execute function public.notify_boarding_code_ready();

create or replace function public.notify_driver_service_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.services is distinct from old.services then
    insert into public.notifications(user_id, title, body, data)
    values (
      new.user_id,
      'Service mis à jour',
      'La modification de vos services a été prise en compte.',
      jsonb_build_object('event', 'service_change_decision', 'route', '/driver/services')
    );
  end if;
  return new;
end;
$$;
create trigger driver_profiles_notify_service_decision after update of services on public.driver_profiles
  for each row execute function public.notify_driver_service_decision();

create or replace function public.notify_new_driver_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications(user_id, title, body, data)
  values (
    new.to_user_id,
    'Nouvel avis reçu',
    'Un passager vient de publier un avis sur votre profil conducteur.',
    jsonb_build_object('event', 'new_review', 'route', '/driver/history', 'request_id', new.request_id, 'trip_id', new.trip_id)
  );
  return new;
end;
$$;
create trigger ratings_notify_driver after insert on public.ratings
  for each row when (new.request_id is not null)
  execute function public.notify_new_driver_review();

create or replace function public.send_payment_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare sent integer;
begin
  if auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Traitement réservé au planificateur serveur.' using errcode = '42501';
  end if;
  with due as (
    update public.payments payment
      set reminder_sent_at = now(), updated_at = now()
    from public.requests request_row
    where payment.request_id = request_row.id
      and payment.status = 'en_attente'
      and payment.reminder_sent_at is null
      and payment.created_at <= now() - interval '10 minutes'
      and payment.created_at > now() - interval '15 minutes'
      and request_row.status = 'confirmee'
    returning payment.request_id
  )
  insert into public.notifications(user_id, title, body, data)
  select request_row.passenger_id, 'Paiement en attente', 'Il vous reste quelques minutes pour confirmer le paiement de votre trajet.',
    jsonb_build_object('event', 'payment_reminder', 'route', '/payment/' || due.request_id, 'request_id', due.request_id)
  from due join public.requests request_row on request_row.id = due.request_id;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_payment_reminders() from public, anon, authenticated;
grant execute on function public.send_payment_reminders() to service_role;

create or replace function public.send_upcoming_departure_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare sent integer;
begin
  if auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Traitement réservé au planificateur serveur.' using errcode = '42501';
  end if;
  with due as (
    update public.trips
      set departure_reminder_sent_at = now(), updated_at = now()
    where status = 'confirme'
      and departure_reminder_sent_at is null
      and depart_at > now() + interval '29 minutes'
      and depart_at <= now() + interval '30 minutes'
    returning id, driver_id, depart_at
  )
  insert into public.notifications(user_id, title, body, data)
  select driver_id, 'Départ dans 30 minutes', 'Votre départ confirmé approche. Préparez votre véhicule et votre point de rendez-vous.',
    jsonb_build_object('event', 'trip_departure_reminder', 'route', '/driver', 'trip_id', id)
  from due;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_upcoming_departure_reminders() from public, anon, authenticated;
grant execute on function public.send_upcoming_departure_reminders() to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('mon-combi-payment-reminders', 'mon-combi-departure-reminders');
    perform cron.schedule('mon-combi-payment-reminders', '* * * * *', 'select public.send_payment_reminders();');
    perform cron.schedule('mon-combi-departure-reminders', '* * * * *', 'select public.send_upcoming_departure_reminders();');
  else
    raise notice 'pg_cron unavailable; schedule both notification reminder functions every minute with service_role.';
  end if;
exception when undefined_table or undefined_function or insufficient_privilege then
  raise notice 'Unable to configure pg_cron; schedule both notification reminder functions every minute with service_role.';
end
$$;

drop function if exists public.get_my_rating_targets();
drop function if exists public.submit_rating(uuid, uuid, integer, text);

create function public.get_my_rating_targets()
returns table(request_id uuid, trip_id uuid, to_user_id uuid, display_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  return query
  select request_row.id, trip_row.id, trip_row.driver_id,
    coalesce(nullif(driver.full_name, ''), 'Conducteur')
  from public.requests request_row
  join public.trips trip_row on trip_row.id = request_row.trip_id and trip_row.status = 'termine'
  join public.profiles driver on driver.id = trip_row.driver_id
  where request_row.passenger_id = auth.uid()
    and request_row.status = 'terminee'
    and exists (
      select 1 from public.payments payment
      where payment.request_id = request_row.id and payment.status = 'paye' and payment.paid_at is not null
    )
    and not exists (select 1 from public.ratings rating where rating.request_id = request_row.id)
  order by trip_row.depart_at desc;
end;
$$;
revoke all on function public.get_my_rating_targets() from public, anon;
grant execute on function public.get_my_rating_targets() to authenticated;

create function public.get_my_rating_for_request(p_request_id uuid)
returns table(request_id uuid, trip_id uuid, to_user_id uuid, display_name text, my_stars integer, my_tags text[], my_comment text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  return query
  select request_row.id, trip_row.id, trip_row.driver_id,
    coalesce(nullif(driver.full_name, ''), 'Conducteur'),
    rating.stars, coalesce(rating.tags, '{}'::text[]), rating.comment
  from public.requests request_row
  join public.trips trip_row on trip_row.id = request_row.trip_id and trip_row.status = 'termine'
  join public.profiles driver on driver.id = trip_row.driver_id
  left join public.ratings rating on rating.request_id = request_row.id and rating.from_user_id = auth.uid()
  where request_row.id = p_request_id
    and request_row.passenger_id = auth.uid()
    and request_row.status = 'terminee'
    and exists (
      select 1 from public.payments payment
      where payment.request_id = request_row.id and payment.status = 'paye' and payment.paid_at is not null
    );
end;
$$;
revoke all on function public.get_my_rating_for_request(uuid) from public, anon;
grant execute on function public.get_my_rating_for_request(uuid) to authenticated;

create function public.submit_rating(p_request_id uuid, p_stars integer, p_tags text[], p_comment text default null)
returns public.ratings
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  trip_id uuid;
  driver_id uuid;
  result public.ratings%rowtype;
begin
  if actor is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'La note doit être comprise entre 1 et 5.'; end if;
  if p_comment is not null and length(trim(p_comment)) > 500 then raise exception 'Le commentaire est trop long.'; end if;
  if cardinality(coalesce(p_tags, '{}')) > 4
    or exists (
      select 1
      from unnest(coalesce(p_tags, '{}')) as selected_tag(tag)
      where selected_tag.tag not in ('ponctuel', 'conduite_agreable', 'vehicule_propre', 'courtois')
    ) then
    raise exception 'Les critères sélectionnés ne sont pas valides.';
  end if;
  select trip_row.id, trip_row.driver_id into trip_id, driver_id
  from public.requests request_row
  join public.trips trip_row on trip_row.id = request_row.trip_id
  where request_row.id = p_request_id
    and request_row.passenger_id = actor
    and request_row.status = 'terminee'
    and trip_row.status = 'termine'
    and exists (
      select 1 from public.payments payment
      where payment.request_id = request_row.id and payment.status = 'paye' and payment.paid_at is not null
    )
  for share of request_row, trip_row;
  if trip_id is null then raise exception 'Seuls les trajets payés et terminés peuvent être évalués.'; end if;
  insert into public.ratings(request_id, trip_id, from_user_id, to_user_id, stars, tags, comment)
  values (
    p_request_id, trip_id, actor, driver_id, p_stars,
    array(select distinct tag from unnest(coalesce(p_tags, '{}')) tag),
    nullif(trim(p_comment), '')
  )
  returning * into result;
  return result;
exception when unique_violation then
  raise exception 'Vous avez déjà évalué le conducteur pour cette demande.';
end;
$$;
revoke all on function public.submit_rating(uuid, integer, text[], text) from public, anon;
grant execute on function public.submit_rating(uuid, integer, text[], text) to authenticated;

create function public.get_driver_reviews()
returns table(
  review_id uuid,
  average_rating numeric,
  review_count integer,
  stars integer,
  star_count integer,
  passenger_first_name text,
  passenger_last_initial text,
  tags text[],
  comment text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists (select 1 from public.driver_profiles where user_id = actor) then
    raise exception 'Accès réservé au compte conducteur.' using errcode = '42501';
  end if;
  return query
  with reviews as (
    select rating.*, passenger.full_name
    from public.ratings rating
    join public.requests request_row
      on request_row.id = rating.request_id
      and request_row.passenger_id = rating.from_user_id
      and request_row.status = 'terminee'
    join public.trips trip_row
      on trip_row.id = request_row.trip_id
      and trip_row.driver_id = rating.to_user_id
      and trip_row.status = 'termine'
    join public.profiles passenger on passenger.id = rating.from_user_id
    where rating.to_user_id = actor
      and rating.request_id is not null
      and exists (
        select 1 from public.payments payment
        where payment.request_id = request_row.id
          and payment.status = 'paye'
          and payment.paid_at is not null
      )
  )
  select rating.id,
    (select avg(all_ratings.stars)::numeric(3, 2) from reviews all_ratings),
    (select count(*)::integer from reviews all_ratings),
    rating.stars,
    (select count(*)::integer from reviews same_star where same_star.stars = rating.stars),
    coalesce(nullif((regexp_split_to_array(trim(rating.full_name), '\s+'))[1], ''), 'Voyageur'),
    case
      when array_length(regexp_split_to_array(trim(rating.full_name), '\s+'), 1) > 1
      then upper(left((regexp_split_to_array(trim(rating.full_name), '\s+'))[array_length(regexp_split_to_array(trim(rating.full_name), '\s+'), 1)], 1))
      else ''
    end,
    rating.tags,
    rating.comment,
    rating.created_at
  from reviews rating
  order by rating.created_at desc;
end;
$$;
revoke all on function public.get_driver_reviews() from public, anon;
grant execute on function public.get_driver_reviews() to authenticated;

create function public.get_public_trip_ratings(p_trip_ids uuid[])
returns table(trip_id uuid, rating_avg numeric, rating_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  return query
  select trip_row.id, driver.rating_avg, driver.rating_count
  from public.trips trip_row
  join public.driver_profiles driver on driver.user_id = trip_row.driver_id
  where trip_row.id = any(coalesce(p_trip_ids, array[]::uuid[]))
    and trip_row.status in ('ouvert', 'confirme');
end;
$$;
revoke all on function public.get_public_trip_ratings(uuid[]) from public, anon;
grant execute on function public.get_public_trip_ratings(uuid[]) to authenticated;
