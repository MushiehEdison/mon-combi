-- DEV ONLY. Run with a trusted SQL editor / postgres role against a disposable test project.
-- Replace the UUID below with a passenger request linked to a demo trip.
-- Each block shows one status transition for UI review; never run against production data.
\set request_id '00000000-0000-0000-0000-000000000000'

-- Confirmation from a driver (pending -> confirmed).
update public.requests set status = 'confirmee', updated_at = now()
where id = :'request_id'::uuid and status = 'en_attente';

-- Payment UI test only. This inserts a fake paid record so contact access may be tested.
-- Provide amount and method consistent with the linked request and configured commission.
-- Do not use this as a payment implementation.
-- update public.requests set status = 'payee', updated_at = now() where id = :'request_id'::uuid and status = 'confirmee';
-- insert into public.payments(request_id, amount, commission_rate, commission_amount, driver_net, method, status, paid_at)
-- select r.id, r.price_per_seat * r.seats, 0, 0, r.price_per_seat * r.seats, 'mtn_momo', 'paye', now()
-- from public.requests r where r.id = :'request_id'::uuid and r.status = 'payee'
-- and not exists(select 1 from public.payments p where p.request_id = r.id);

-- Ride UI tests (payee -> in progress -> completed).
-- update public.requests set status = 'en_cours', updated_at = now() where id = :'request_id'::uuid and status = 'payee';
-- update public.requests set status = 'terminee', updated_at = now() where id = :'request_id'::uuid and status = 'en_cours';
