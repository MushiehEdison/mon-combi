-- DEVELOPMENT ONLY. Not a migration and not loaded by supabase db reset.
-- Replace the UUID below with an existing driver's public.profiles.id that owns a vehicle.
\if :{?driver_user_id}
\else
\set driver_user_id 'REPLACE_WITH_EXISTING_DRIVER_UUID'
\endif

with driver_vehicle as (
  select v.id
  from public.vehicles v
  where v.driver_id = :'driver_user_id'::uuid
  order by v.created_at
  limit 1
), samples(service, origin_name, destination_city, departure_time, seats, price_key) as (
  values
    ('pro'::public.service_type, 'Bonamoussadi', 'Yaoundé', (date_trunc('day', now() at time zone 'Africa/Douala') at time zone 'Africa/Douala') + interval '1 day 08:00', 4, 'price_per_seat_pro'),
    ('partage'::public.service_type, 'Akwa', 'Yaoundé', (date_trunc('day', now() at time zone 'Africa/Douala') at time zone 'Africa/Douala') + interval '1 day 13:00', 3, 'partage_price_min'),
    ('pro'::public.service_type, 'Poste Centrale', 'Douala', (date_trunc('day', now() at time zone 'Africa/Douala') at time zone 'Africa/Douala') + interval '1 day 16:00', 4, 'price_per_seat_pro')
), demo_prices as (
  select key, (value #>> '{}')::integer as price from public.config where key in ('price_per_seat_pro', 'partage_price_min')
)
insert into public.trips (driver_id, vehicle_id, service, origin_point_id, destination_city, depart_at, seats_total, price_per_seat, status)
select
  :'driver_user_id'::uuid,
  driver_vehicle.id,
  samples.service,
  pickup_points.id,
  samples.destination_city,
  samples.departure_time,
  samples.seats,
  demo_prices.price,
  'ouvert'::public.trip_status
from samples
join public.pickup_points on pickup_points.name = samples.origin_name
cross join driver_vehicle
join demo_prices on demo_prices.key = samples.price_key;

-- If this inserts zero rows, first create a vehicle for the supplied driver and confirm the point names exist.
