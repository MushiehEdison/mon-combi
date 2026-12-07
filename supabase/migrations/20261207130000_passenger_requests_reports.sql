-- Step 7: validated passenger request creation, cancellation and private reports.
alter table public.requests add column if not exists destination_label text;
alter table public.requests add column if not exists price_per_seat integer check (price_per_seat is null or price_per_seat > 0);

create table if not exists public.reports (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null references public.requests(id) on delete cascade,
  type text not null check (type in ('probleme', 'objet_perdu')),
  message text not null check (length(trim(message)) between 1 and 2000),
  status text not null default 'nouveau' check (status in ('nouveau', 'en_cours', 'traite')),
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
create policy reports_select_owner_or_admin on public.reports for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());
create policy reports_insert_owner on public.reports for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.requests r where r.id = request_id and r.passenger_id = (select auth.uid())
  ));
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant insert (user_id, request_id, type, message) on public.reports to authenticated;

create or replace function public.create_request(
  p_origin_point_id uuid,
  p_destination_city text,
  p_depart_at timestamptz,
  p_seats integer,
  p_trip_id uuid default null,
  p_destination_label text default null
) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  pickup public.pickup_points%rowtype;
  chosen_trip public.trips%rowtype;
  unit_price integer;
  result public.requests%rowtype;
  open_price integer;
begin
  if caller_id is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  if p_seats is null or p_seats < 1 or p_seats > 10 then raise exception 'Le nombre de places doit être compris entre 1 et 10.'; end if;
  if p_depart_at is null or p_depart_at <= now() then raise exception 'Le départ doit être dans le futur.'; end if;
  if p_destination_city is null or p_destination_city not in ('Douala', 'Yaoundé') then raise exception 'Ville d’arrivée invalide.'; end if;
  select * into pickup from public.pickup_points where id = p_origin_point_id and active for share;
  if not found then raise exception 'Ce point de rendez-vous est indisponible.'; end if;
  if pickup.city = p_destination_city then raise exception 'La ville d’arrivée doit être différente du départ.'; end if;
  if p_trip_id is not null then
    select * into chosen_trip from public.trips where id = p_trip_id for update;
    if not found or chosen_trip.status not in ('ouvert', 'confirme') or chosen_trip.depart_at <= now()
      or chosen_trip.origin_point_id <> p_origin_point_id or chosen_trip.destination_city <> p_destination_city
      or chosen_trip.depart_at <> p_depart_at or chosen_trip.service = 'cargo' then
      raise exception 'Ce départ n’est plus disponible.';
    end if;
    if chosen_trip.seats_total - chosen_trip.seats_taken - coalesce((
      select sum(r.seats) from public.requests r where r.trip_id = chosen_trip.id
      and r.status in ('en_attente','confirmee','payee','en_cours')
    ), 0) < p_seats then raise exception 'Il ne reste pas assez de places pour ce départ.'; end if;
    if exists (select 1 from public.requests r where r.trip_id = chosen_trip.id and r.passenger_id = caller_id
      and r.status in ('en_attente','confirmee','payee','en_cours')) then
      raise exception 'Vous avez déjà une demande active pour ce départ.';
    end if;
    unit_price := chosen_trip.price_per_seat;
  else
    select coalesce((c.value #>> '{}')::integer, 0) into open_price from public.config c where c.key = 'price_per_seat_pro';
    if coalesce(open_price, 0) <= 0 then raise exception 'Le tarif des demandes ouvertes n’est pas configuré.'; end if;
    unit_price := open_price;
  end if;
  insert into public.requests(passenger_id, origin_point_id, destination_city, depart_at, seats, status, trip_id, destination_label, price_per_seat)
  values (caller_id, p_origin_point_id, p_destination_city, p_depart_at, p_seats, 'en_attente', p_trip_id,
    nullif(trim(p_destination_label), ''), unit_price) returning * into result;
  return result;
end;
$$;

create or replace function public.cancel_request(p_request_id uuid) returns public.requests
language plpgsql security definer set search_path = '' as $$
declare caller_id uuid := auth.uid(); result public.requests%rowtype;
begin
  if caller_id is null then raise exception 'Connexion requise.' using errcode = '28000'; end if;
  select * into result from public.requests where id = p_request_id and passenger_id = caller_id for update;
  if not found then raise exception 'Demande introuvable.' using errcode = 'P0002'; end if;
  if result.status not in ('en_attente','confirmee') or exists (
    select 1 from public.payments p where p.request_id = p_request_id and p.paid_at is not null
  ) then raise exception 'Cette demande ne peut plus être annulée.'; end if;
  update public.requests set status = 'annulee', updated_at = now() where id = p_request_id returning * into result;
  return result;
end;
$$;
revoke all on function public.create_request(uuid,text,timestamptz,integer,uuid,text) from public, anon;
revoke all on function public.cancel_request(uuid) from public, anon;
grant execute on function public.create_request(uuid,text,timestamptz,integer,uuid,text) to authenticated;
grant execute on function public.cancel_request(uuid) to authenticated;

-- Safe history details: never returns a passenger or driver phone number.
create or replace function public.get_my_request_history(p_limit integer default 20, p_offset integer default 0)
returns table (
  id uuid, passenger_id uuid, origin_point_id uuid, destination_city text, destination_label text,
  depart_at timestamptz, seats integer, status public.request_status, trip_id uuid,
  price_per_seat integer, created_at timestamptz, point_name text, landmark text,
  driver_name text, rating_avg numeric, rating_count integer, vehicle_label text, payment_paid boolean
) language sql stable security definer set search_path = '' as $$
  select r.id, r.passenger_id, r.origin_point_id, r.destination_city, r.destination_label,
    r.depart_at, r.seats, r.status, r.trip_id, r.price_per_seat, r.created_at,
    pp.name, pp.landmark,
    case when r.status in ('confirmee','payee','en_cours','terminee') then driver.full_name else null end,
    case when r.status in ('confirmee','payee','en_cours','terminee') then dp.rating_avg else null end,
    case when r.status in ('confirmee','payee','en_cours','terminee') then dp.rating_count else null end,
    case when r.status in ('confirmee','payee','en_cours','terminee') then concat(v.brand, ' ', v.model) else null end,
    exists(select 1 from public.payments p where p.request_id = r.id and p.paid_at is not null)
  from public.requests r
  join public.pickup_points pp on pp.id = r.origin_point_id
  left join public.trips t on t.id = r.trip_id
  left join public.profiles driver on driver.id = t.driver_id
  left join public.driver_profiles dp on dp.user_id = t.driver_id
  left join public.vehicles v on v.id = t.vehicle_id
  where auth.uid() is not null and r.passenger_id = (select auth.uid())
  order by r.depart_at desc, r.created_at desc
  limit greatest(1, least(coalesce(p_limit,20),100)) offset greatest(coalesce(p_offset,0),0);
$$;
revoke all on function public.get_my_request_history(integer,integer) from public, anon;
grant execute on function public.get_my_request_history(integer,integer) to authenticated;

do $$ begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'requests') then
    alter publication supabase_realtime add table public.requests;
  end if;
end $$;
