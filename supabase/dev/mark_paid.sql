-- DEV ONLY. Run in the Supabase SQL editor against a disposable project.
-- Replace the request UUID and choose a six-digit code. This creates a fake payment
-- and boarding code for UI tests; never use this helper on production data.
-- The code is for the test fixture only and must never be shown or logged by the app.
do $$
declare
  test_request_id uuid := 'REPLACE_WITH_CONFIRMED_REQUEST_UUID';
  test_boarding_code text := '482615';
begin
  update public.requests set status='payee',updated_at=now()
  where id=test_request_id and status='confirmee';

  insert into public.payments(request_id,amount,commission_rate,commission_amount,driver_net,method,status,paid_at)
  select r.id,r.price_per_seat*r.seats,coalesce((c.value #>> '{}')::numeric,0),
    round(r.price_per_seat*r.seats*coalesce((c.value #>> '{}')::numeric,0))::integer,
    r.price_per_seat*r.seats-round(r.price_per_seat*r.seats*coalesce((c.value #>> '{}')::numeric,0))::integer,
    'mtn_momo','paye',now()
  from public.requests r left join public.config c on c.key='commission_rate'
  where r.id=test_request_id and r.status='payee'
    and not exists(select 1 from public.payments p where p.request_id=r.id);

  insert into public.boarding_codes(request_id,trip_id,code)
  select r.id,r.trip_id,test_boarding_code from public.requests r
  where r.id=test_request_id and r.status='payee' and r.trip_id is not null
  on conflict(request_id) do nothing;
end $$;

-- Expected: one paid request with one six-digit boarding code on its assigned trip.
-- To reset this fixture, delete its boarding_codes and payments rows and return the request to confirmee.
