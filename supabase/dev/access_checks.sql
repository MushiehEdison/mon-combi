-- Manual RLS checks for a local/test database only. Replace each UUID with fixture IDs.
-- Run with psql against the local database after `npx supabase db reset`.
-- ON_ERROR_STOP stays off so each expected-error block can roll back and continue.
\set ON_ERROR_STOP off

-- 1) Non-admins cannot make themselves administrators.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_USER_UUID', true);
update public.profiles set is_admin = true where id = 'REPLACE_WITH_USER_UUID'::uuid;
-- Expected: ERROR from profiles_guard_admin_flag; the update does not apply.
rollback;

-- 2) Non-admins cannot make themselves drivers by editing profiles directly.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_USER_UUID', true);
update public.profiles set is_driver = true where id = 'REPLACE_WITH_USER_UUID'::uuid;
-- Expected: ERROR from profiles_guard_admin_flag; use public.become_driver() instead.
rollback;

-- 3) become_driver derives identity from auth.uid() and is safe to call twice.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_USER_UUID', true);
select public.become_driver();
select public.become_driver();
select is_driver from public.profiles where id = 'REPLACE_WITH_USER_UUID'::uuid;
-- Expected: both calls return the same driver_profiles.id; is_driver is true and only one row exists.
rollback;

-- 4) A driver cannot approve their own verification.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_DRIVER_UUID', true);
update public.driver_profiles
set verification_status = 'valide'
where user_id = 'REPLACE_WITH_DRIVER_UUID'::uuid;
-- Expected: ERROR from guard_driver_verification; status remains unchanged.
rollback;

-- 5) A passenger cannot create a payment.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
insert into public.payments (request_id, amount, commission_rate, commission_amount, driver_net, method)
values ('REPLACE_WITH_OWN_REQUEST_UUID'::uuid, 7000, 0.10, 700, 6300, 'mtn_momo');
-- Expected: ERROR from payments_guard_write (or RLS denial); no payment row is created.
rollback;

-- 6) A passenger cannot edit a payment they can read.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
update public.payments set amount = amount + 1
where id = 'REPLACE_WITH_OWN_PAYMENT_UUID'::uuid;
-- Expected: UPDATE 0 because participants have no payment update policy; amount is unchanged.
rollback;

-- 7) A driver cannot edit a passenger's payment.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_DRIVER_UUID', true);
update public.payments set amount = amount + 1
where id = 'REPLACE_WITH_PASSENGER_PAYMENT_UUID'::uuid;
-- Expected: UPDATE 0; amount is unchanged.
rollback;

-- Step 11: only the request owner can read their payment; drivers and other
-- passengers cannot access the payment row or receipt details.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_OTHER_PASSENGER_UUID', true);
select id,amount,commission_amount,driver_net from public.payments
where request_id='REPLACE_WITH_OWN_PAID_REQUEST_UUID'::uuid;
select * from public.get_my_payment_receipt('REPLACE_WITH_OWN_PAYMENT_UUID'::uuid);
-- Expected: zero direct payment rows and zero receipt rows.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_DRIVER_UUID', true);
select id,amount,commission_amount,driver_net from public.payments
where request_id='REPLACE_WITH_PASSENGER_PAYMENT_REQUEST_UUID'::uuid;
update public.payments set amount=amount+1 where id='REPLACE_WITH_PASSENGER_PAYMENT_UUID'::uuid;
-- Expected: zero rows read; direct amount changes fail at the table privilege boundary.
rollback;

-- Only a request owner can start payment; prices and splits are computed in SQL.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select * from public.start_payment('REPLACE_WITH_OTHER_USERS_REQUEST_UUID'::uuid,'mtn_momo','+237612345678');
-- Expected: error; another passenger cannot create a payment.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select * from public.start_payment('REPLACE_WITH_OWN_CONFIRMED_REQUEST_UUID'::uuid,'mtn_momo','+237612345678');
select * from public.start_payment('REPLACE_WITH_OWN_CONFIRMED_REQUEST_UUID'::uuid,'orange_money','+237612345678');
-- Expected: first amount = seats * trip.price_per_seat, commission is rounded to FCFA,
-- and the duplicate pending payment is rejected.
rollback;

-- A passenger cannot confirm a payment and a driver cannot create a payout.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select public.mark_payment_paid('REPLACE_WITH_OWN_PENDING_PAYMENT_UUID'::uuid);
-- Expected: permission denied.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_DRIVER_UUID', true);
select public.create_driver_payout('REPLACE_WITH_TRIP_DRIVER_UUID'::uuid,array['REPLACE_WITH_COMPLETED_BOARDED_PAYMENT_UUID'::uuid],'mtn_momo',null);
-- Expected: permission denied.
rollback;

-- 8) Before payment, the driver cannot read the passenger phone, and get_contact returns NULL.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_DRIVER_UUID', true);
select id, phone, email from public.profiles
where id = 'REPLACE_WITH_PASSENGER_UUID'::uuid;
-- Expected: zero rows.
select public.get_contact('REPLACE_WITH_UNPAID_REQUEST_UUID'::uuid);
-- Expected: NULL.
rollback;

-- 9) Anonymous users cannot execute driver-only or enrollment functions.
begin;
set local role anon;
select public.open_requests_for_driver(4.05, 9.70, 5000);
-- Expected: permission denied for function open_requests_for_driver.
rollback;
begin;
set local role anon;
select public.become_driver();
-- Expected: permission denied for function become_driver.
rollback;

-- 10) A user cannot read another driver's document rows or private files.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_USER_UUID', true);
select id, storage_path from public.documents
where driver_id = 'REPLACE_WITH_OTHER_DRIVER_UUID'::uuid;
-- Expected: zero rows.
select name from storage.objects
where bucket_id = 'driver-documents'
  and (storage.foldername(name))[1] = 'REPLACE_WITH_OTHER_DRIVER_UUID';
-- Expected: zero rows.
rollback;

-- 11) A driver cannot change trip.seats_taken directly.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_DRIVER_UUID', true);
update public.trips set seats_taken = seats_taken + 1
where id = 'REPLACE_WITH_OWN_TRIP_UUID'::uuid;
-- Expected: ERROR from trips_guard_seats_taken; count is unchanged.
rollback;

-- 12) A passenger cannot change request status to anything except annulée.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
update public.requests set status = 'confirmee'
where id = 'REPLACE_WITH_OWN_UNPAID_REQUEST_UUID'::uuid;
-- Expected: ERROR from requests_guard_cancellation; status is unchanged.
rollback;

-- 13) A passenger can cancel their own unpaid request, without changing its other fields.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
update public.requests set status = 'annulee'
where id = 'REPLACE_WITH_OWN_UNPAID_REQUEST_UUID'::uuid
returning id, status;
-- Expected: one row with status annulee. Rollback below restores the fixture.
rollback;

-- 14) A passenger cannot cancel a paid request.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
update public.requests set status = 'annulee'
where id = 'REPLACE_WITH_OWN_PAID_REQUEST_UUID'::uuid;
-- Expected: UPDATE 0 (the paid request is excluded by the RLS policy); status is unchanged.
rollback;

-- 15) Anonymous read inventory. These three queries are allowed; restricted reads below are denied/empty.
begin;
set local role anon;
select count(*) from public.pickup_points;
select count(*) from public.config;
select count(*) from public.trips where status in ('ouvert', 'confirme');
-- Expected: these three reads succeed. Anonymous access to other app data is denied.
rollback;

begin;
set local role anon;
select name from storage.objects where bucket_id in ('avatars', 'vehicle-photos', 'driver-documents');
-- Expected: zero rows (or permission denied if the local Storage schema grants no direct table access).
rollback;

begin;
set local role anon;
select id, phone, email from public.profiles;
-- Expected: permission denied; anonymous callers cannot read profile/contact columns.
rollback;

-- 16) A passenger creates a request for a valid, future trip; server owns the price.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select (public.create_request(
  'REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,
  'Yaoundé',
  now() + interval '1 day',
  1,
  'REPLACE_WITH_OPEN_TRIP_UUID'::uuid,
  'Centre-ville'
)).status;
-- Expected: en_attente; returned price_per_seat matches the trip, not a client value.
rollback;

-- An open request without a linked trip uses the configured server price.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select (public.create_request(
  'REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,
  'Yaoundé',
  now() + interval '1 day',
  2,
  null,
  'Quartier choisi'
)).status;
-- Expected: en_attente, trip_id is null, and price_per_seat matches config.price_per_seat_pro.
rollback;

-- 17) Invalid request inputs are rejected and create no row.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select public.create_request('REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid, 'Yaoundé', now() + interval '1 day', 11, null, null);
-- Expected: error (seat count must be 1..10).
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select public.create_request('REPLACE_WITH_INACTIVE_PICKUP_POINT_UUID'::uuid, 'Yaoundé', now() + interval '1 day', 1, null, null);
-- Expected: error (pickup point unavailable).
rollback;

-- 18) A passenger cancels their own unpaid request through the guarded RPC.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select (public.cancel_request('REPLACE_WITH_OWN_UNPAID_REQUEST_UUID'::uuid)).status;
-- Expected: annulee.
rollback;

-- 19) Another passenger cannot cancel the fixture owner's request.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_OTHER_PASSENGER_UUID', true);
select public.cancel_request('REPLACE_WITH_OWN_UNPAID_REQUEST_UUID'::uuid);
-- Expected: error (Demande introuvable); original request is unchanged.
rollback;

-- 20) A paid request cannot be cancelled through the RPC.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select public.cancel_request('REPLACE_WITH_OWN_PAID_REQUEST_UUID'::uuid);
-- Expected: error (request cannot be cancelled); status remains paid/confirmed.
rollback;

-- 21) The owner can submit and read a report for their request; other users cannot.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
insert into public.reports(user_id, request_id, type, message)
values ('REPLACE_WITH_PASSENGER_UUID'::uuid, 'REPLACE_WITH_OWN_REQUEST_UUID'::uuid, 'probleme', 'Test de signalement');
select count(*) from public.reports where user_id = 'REPLACE_WITH_PASSENGER_UUID'::uuid;
-- Expected: insert succeeds and the owner can read their report.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_OTHER_PASSENGER_UUID', true);
insert into public.reports(user_id, request_id, type, message)
values ('REPLACE_WITH_OTHER_PASSENGER_UUID'::uuid, 'REPLACE_WITH_OWN_REQUEST_UUID'::uuid, 'objet_perdu', 'Test interdit');
-- Expected: RLS violation because the request does not belong to this user.
rollback;

-- 22) Safe history contains only the caller's rows and no phone field.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PASSENGER_UUID', true);
select id, driver_name, rating_avg, vehicle_label, payment_paid
from public.get_my_request_history(20, 0);
-- Expected: only this passenger's rows; driver details are null before confirmation.
rollback;

-- 23) A driver cannot write their own verification state or rejection fields.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_DRIVER_UUID', true);
update public.driver_profiles set verification_status = 'valide', rejection_reason = null
where user_id = 'REPLACE_WITH_DRIVER_UUID'::uuid;
-- Expected: ERROR from driver_profiles_guard_verification; state remains unchanged.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_DRIVER_UUID', true);
update public.documents set status = 'valide', reviewed_by = 'REPLACE_WITH_DRIVER_UUID'::uuid,
  reviewed_at = now(), rejection_reason = null
where id = 'REPLACE_WITH_OWN_DOCUMENT_UUID'::uuid;
-- Expected: ERROR from documents_guard_review; driver review fields remain unchanged.
rollback;

-- 24) submit_verification reports the vehicle/document types missing and does not alter status.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_INCOMPLETE_DRIVER_UUID', true);
select public.submit_verification();
-- Expected: an error listing Véhicule and each missing document type; status stays non_soumis.
rollback;

-- 25) A complete driver dossier can be submitted; a trusted admin can review it.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_COMPLETE_DRIVER_UUID', true);
select (public.submit_verification()).verification_status;
-- Expected: en_verification.
rollback;
begin;
set local role anon;
select public.submit_verification();
-- Expected: permission denied for function submit_verification.
rollback;

-- Step 9 fixtures: replace each marker with existing disposable test rows.
-- 28) Anonymous callers cannot execute any driver business/read function.
begin;
set local role anon;
select public.driver_publish_trip('pro','REPLACE_WITH_POINT_UUID'::uuid,'Yaoundé',now()+interval '1 day',3,7000);
-- Expected: permission denied for function driver_publish_trip.
rollback;
begin;
set local role anon;
select * from public.driver_requests_feed(4.05,9.70,10000);
-- Expected: permission denied for function driver_requests_feed.
rollback;

-- 29) An unverified driver cannot publish, accept, decline, arrive, board, start, complete or cancel.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_UNVERIFIED_DRIVER_UUID',true);
select public.driver_publish_trip('pro','REPLACE_WITH_POINT_UUID'::uuid,'Yaoundé',now()+interval '1 day',3,7000);
-- Expected: error that driver verification is required; no trip is inserted.
rollback;

-- 29b) A verified driver can publish Combi Pro only at the configured Pro price.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_VERIFIED_PRO_DRIVER_UUID',true);
select (public.driver_publish_trip('pro','REPLACE_WITH_POINT_UUID'::uuid,'Yaoundé',now()+interval '1 day',3,1)).price_per_seat;
-- Expected: inserted price_per_seat equals config.price_per_seat_pro, regardless of the supplied 1.
rollback;

-- 29c) Combi Partage rejects values below/above config.partage_price_min/max and accepts a value inside it.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_VERIFIED_PARTAGE_DRIVER_UUID',true);
select public.driver_publish_trip('partage','REPLACE_WITH_POINT_UUID'::uuid,'Yaoundé',now()+interval '1 day',3,1);
-- Expected: minimum-price error and no trip inserted.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_VERIFIED_PARTAGE_DRIVER_UUID',true);
select (public.driver_publish_trip('partage','REPLACE_WITH_POINT_UUID'::uuid,'Yaoundé',now()+interval '1 day',3,
  (select (value #>> '{}')::integer from public.config where key='partage_price_min'))).price_per_seat;
-- Expected: price is the supplied value and is inside config.partage_price_min/max.
rollback;

-- 30) A verified driver cannot accept or decline another driver's already-assigned request.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_VERIFIED_DRIVER_UUID',true);
select public.accept_request('REPLACE_WITH_REQUEST_ON_ANOTHER_DRIVER_TRIP'::uuid,'REPLACE_WITH_OTHER_DRIVER_TRIP_UUID'::uuid);
-- Expected: error that the request belongs to another trip or does not match; no seats change.
rollback;

-- 30b) A verified owner accepts a matching request once; repeating it cannot reserve seats twice.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select (public.accept_request('REPLACE_WITH_MATCHING_REQUEST_UUID'::uuid,'REPLACE_WITH_OWN_TRIP_UUID'::uuid)).status;
-- Expected: confirmee, trip seats_taken increments by the request seats exactly once; minimum threshold may confirm the trip and notify its passengers.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_VERIFIED_DRIVER_UUID',true);
select public.decline_request('REPLACE_WITH_REQUEST_ON_ANOTHER_DRIVER_TRIP'::uuid);
-- Expected: error that the request does not belong to this driver; request status unchanged.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select (public.decline_request('REPLACE_WITH_OWN_PENDING_REQUEST_UUID'::uuid)).status;
-- Expected: annulee and one notification to the request owner.
rollback;

-- 33b) The trip owner may mark arrival and receives no duplicate passenger notifications on retry.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select public.driver_arrived('REPLACE_WITH_OWN_TRIP_UUID'::uuid);
-- Expected: driver_arrived_at set once and one notification per passenger request.
select public.driver_arrived('REPLACE_WITH_OWN_TRIP_UUID'::uuid);
-- Expected: no additional notification rows.
rollback;

-- 33c) Verified owner can read their own passenger list and private trip read model.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select * from public.get_driver_trips(false);
select * from public.get_driver_trip_passengers('REPLACE_WITH_OWN_TRIP_UUID'::uuid);
select * from public.driver_requests_feed(4.05,9.70,10000);
-- Expected: only caller-owned trips and their assigned riders; phone is null before payment.
rollback;

-- 33d) Paid rider validates once, the owner starts only after validation, then completes the trip.
-- Use a confirmed trip and a paid request with a code created by supabase/dev/mark_paid.sql.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select * from public.validate_boarding('REPLACE_WITH_CONFIRMED_TRIP_UUID'::uuid,'REPLACE_WITH_VALID_BOARDING_CODE');
-- Expected: one row containing the rider's first name and seats; code is recorded with this driver.
select (public.start_trip('REPLACE_WITH_CONFIRMED_TRIP_UUID'::uuid)).status;
-- Expected: en_cours and validated requests are en_cours.
select (public.complete_trip('REPLACE_WITH_CONFIRMED_TRIP_UUID'::uuid)).status;
-- Expected: termine and linked requests are terminee; no payment or money rows are changed.
rollback;

-- 31) Overbooking is blocked by row locks and the seats_taken capacity check.
-- Use a trip with one free seat and a two-seat pending request; run the same accept call in two sessions.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select public.accept_request('REPLACE_WITH_TWO_SEAT_REQUEST_UUID'::uuid,'REPLACE_WITH_ONE_SEAT_LEFT_TRIP_UUID'::uuid);
-- Expected: error “Il ne reste pas assez de places.” and seats_taken does not change.
rollback;

-- 32) Boarding requires the caller to own the trip, a matching six-digit code and a paid request.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_VERIFIED_DRIVER_UUID',true);
select * from public.validate_boarding('REPLACE_WITH_TRIP_UUID'::uuid,'123456');
-- Expected: ownership error; boarding_codes.validated_at remains null.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select * from public.validate_boarding('REPLACE_WITH_TRIP_UUID'::uuid,'REPLACE_WITH_UNPAID_REQUEST_CODE');
-- Expected: “Paiement non confirmé.”; code stays unvalidated.
rollback;

-- 33) Lifecycle actions reject wrong owners and invalid states.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_VERIFIED_DRIVER_UUID',true);
select public.driver_arrived('REPLACE_WITH_TRIP_UUID'::uuid);
-- Expected: ownership/state error and no passenger notification.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select public.start_trip('REPLACE_WITH_TRIP_WITH_NO_BOARDINGS_UUID'::uuid);
-- Expected: error requiring at least one validated passenger; trip remains confirme.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_VERIFIED_DRIVER_UUID',true);
select public.complete_trip('REPLACE_WITH_TRIP_UUID'::uuid);
-- Expected: error; trip and requests remain unchanged.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_VERIFIED_DRIVER_UUID',true);
select public.cancel_trip('REPLACE_WITH_TRIP_UUID'::uuid);
-- Expected: error; trip seats and requests remain unchanged.
rollback;

-- 34) Successful cancellation of a driver's own future trip sets seats_taken=0,
-- cancels its active requests, and inserts a notification for each affected passenger.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TRIP_OWNER_UUID',true);
select (public.cancel_trip('REPLACE_WITH_OWN_FUTURE_TRIP_UUID'::uuid)).status;
-- Expected: annule; seats_taken is zero; linked confirmee/payee requests are annulee.
rollback;

-- 35) Only the passenger owner can read their linked trip status/cancellation reason.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_PASSENGER_UUID',true);
select * from public.passenger_trip_state('REPLACE_WITH_ANOTHER_PASSENGER_REQUEST_UUID'::uuid);
-- Expected: zero rows.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_REQUEST_PASSENGER_UUID',true);
select * from public.passenger_trip_state('REPLACE_WITH_OWN_REQUEST_UUID'::uuid);
-- Expected: one row with the linked trip state; no passenger phone or other user's details.
rollback;

-- 36) The cancellation worker is private to trusted server roles, never anon/authenticated.
begin;
set local role authenticated;
select public.cancel_unfilled_trips();
-- Expected: permission denied for function cancel_unfilled_trips.
rollback;
begin;
set local role anon;
select public.cancel_unfilled_trips();
-- Expected: permission denied for function cancel_unfilled_trips.
rollback;

-- 26) Only the owner (or an authorized admin reviewer) can read private driver documents.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_OTHER_DRIVER_UUID', true);
select name from storage.objects where bucket_id = 'driver-documents'
  and (storage.foldername(name))[1] = 'REPLACE_WITH_DRIVER_UUID';
-- Expected: zero rows for a different driver; the driver-documents bucket remains private.
rollback;

-- 27) An unverified driver cannot go online, even when bypassing the disabled UI control.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_UNVERIFIED_DRIVER_UUID', true);
update public.driver_profiles set is_online = true
where user_id = 'REPLACE_WITH_UNVERIFIED_DRIVER_UUID'::uuid;
-- Expected: ERROR from driver_profiles_guard_online; is_online stays false.
rollback;

-- Step 10: only an online, verified trip owner can start and publish location updates.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_OWNER_UUID', true);
select public.start_driver_tracking('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid);
select public.publish_driver_location('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid, 4.05, 9.70);
-- Expected: tracking starts only for the verified, online owner and one row is written for this trip.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_OTHER_VERIFIED_DRIVER_UUID', true);
select public.start_driver_tracking('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid);
-- Expected: error; another driver cannot start or publish this trip's location.
rollback;

-- Only the passenger with a completed payment may read a live trip location.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_OWNER_UUID', true);
select public.start_driver_tracking('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid);
select public.publish_driver_location('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid, 4.05, 9.70);
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_UNPAID_PASSENGER_UUID', true);
select count(*) from public.driver_locations where trip_id='REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid;
select * from public.get_paid_driver_location('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid);
-- Expected: zero direct rows and zero RPC rows for an unpaid passenger.
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PAID_PASSENGER_UUID', true);
select count(*) from public.driver_locations where trip_id='REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid;
select * from public.get_paid_driver_location('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid);
-- Expected: one direct row and one RPC row for the paid request owner.
rollback;

-- Location publication is rejected as soon as the trip ends or the driver goes offline.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_TRIP_OWNER_UUID', true);
select public.start_driver_tracking('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid);
select public.publish_driver_location('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid, 4.05, 9.70);
select public.complete_trip('REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid);
select count(*) from public.driver_locations where trip_id='REPLACE_WITH_OWN_ACTIVE_TRIP_UUID'::uuid;
-- Expected: zero retained rows immediately after trip completion.
rollback;

-- Rating RPC validates participant, paid completed trip, stars and one rating per pair.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PAID_PASSENGER_UUID', true);
select public.submit_rating('REPLACE_WITH_COMPLETED_PAID_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_OWNER_UUID'::uuid,6,null);
-- Expected: error because stars must be between 1 and 5.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PAID_PASSENGER_UUID', true);
select public.submit_rating('REPLACE_WITH_ACTIVE_PAID_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_OWNER_UUID'::uuid,5,null);
-- Expected: error because the trip has not been completed.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_NON_PARTICIPANT_UUID', true);
select public.submit_rating('REPLACE_WITH_COMPLETED_PAID_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_OWNER_UUID'::uuid,5,null);
-- Expected: error because the caller is not a paid participant.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_PAID_PASSENGER_UUID', true);
select public.submit_rating('REPLACE_WITH_COMPLETED_PAID_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_OWNER_UUID'::uuid,5,'Trajet agréable');
select public.submit_rating('REPLACE_WITH_COMPLETED_PAID_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_OWNER_UUID'::uuid,4,null);
-- Expected: first rating updates the driver's average/count; the duplicate pair is rejected.
rollback;

-- Only service_role can run the scheduled 24-hour location purge.
begin;
set local role authenticated;
select public.purge_old_driver_locations();
-- Expected: permission denied for authenticated users.
rollback;

-- Step 10 location visibility. Use an existing paid, unpaid and unrelated passenger fixture.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_PAID_PASSENGER_UUID',true);
select * from public.get_paid_driver_location('REPLACE_WITH_PAID_TRIP_UUID'::uuid);
-- Expected: exactly one row with latitude, longitude and updated_at for the trip driver.
select * from public.get_paid_driver_location('REPLACE_WITH_UNPAID_TRIP_UUID'::uuid);
-- Expected: zero rows. The paid-only RPC and the driver_locations SELECT policy both deny access.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_UNRELATED_PASSENGER_UUID',true);
select * from public.get_paid_driver_location('REPLACE_WITH_ANOTHER_USERS_TRIP_UUID'::uuid);
-- Expected: zero rows; no location from another passenger's trip is disclosed.
rollback;

-- Only authenticated owners can mark a notification as read; direct notification writes are revoked.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_PASSENGER_UUID',true);
select public.mark_notification_read('REPLACE_WITH_OWN_NOTIFICATION_UUID'::uuid);
insert into public.notifications(user_id,title,body) values('REPLACE_WITH_PASSENGER_UUID'::uuid,'forged','forged');
-- Expected: mark own notification succeeds; direct INSERT fails with permission denied.
rollback;
begin;
set local role anon;
select public.mark_notification_read('REPLACE_WITH_NOTIFICATION_UUID'::uuid);
-- Expected: permission denied for function mark_notification_read.
rollback;

-- Rating RPC validates participant, trip completion, stars, and duplicate pair.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_COMPLETED_TRIP_PASSENGER_UUID',true);
select public.submit_rating('REPLACE_WITH_COMPLETED_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_DRIVER_UUID'::uuid,5,'Bon trajet');
-- Expected: one rating inserted for the other participant and driver's average/count update.
select public.submit_rating('REPLACE_WITH_COMPLETED_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_DRIVER_UUID'::uuid,5,null);
-- Expected: clear duplicate-rating error; second row is not inserted.
select public.submit_rating('REPLACE_WITH_COMPLETED_TRIP_UUID'::uuid,'REPLACE_WITH_UNRELATED_USER_UUID'::uuid,5,null);
-- Expected: participant validation error.
select public.submit_rating('REPLACE_WITH_COMPLETED_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_DRIVER_UUID'::uuid,6,null);
-- Expected: stars validation error.
rollback;
begin;
set local role anon;
select public.submit_rating('REPLACE_WITH_COMPLETED_TRIP_UUID'::uuid,'REPLACE_WITH_TRIP_DRIVER_UUID'::uuid,5,null);
-- Expected: permission denied for function submit_rating.
rollback;

-- Background tracking cannot be started or published by anonymous users.
begin;
set local role anon;
select public.start_driver_tracking('REPLACE_WITH_TRIP_UUID'::uuid);
select public.publish_driver_location('REPLACE_WITH_TRIP_UUID'::uuid,4.05,9.70);
-- Expected: permission denied for both functions.
rollback;

-- Step 12: authenticated clients cannot publish or edit trips through table writes.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_VERIFIED_DRIVER_UUID',true);
select has_table_privilege(current_user,'public.trips','INSERT') as can_insert_trips,
       has_table_privilege(current_user,'public.trips','UPDATE') as can_update_trips,
       has_table_privilege(current_user,'public.trips','DELETE') as can_delete_trips;
-- Expected: all three values are false.
update public.trips set price_per_seat=price_per_seat+1
where id='REPLACE_WITH_OWN_TRIP_UUID'::uuid;
-- Expected: permission denied; publish/update only through validated RPCs.
rollback;

-- Step 12: a user can submit and read their own deletion request; another user cannot read it.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_PASSENGER_UUID',true);
insert into public.data_deletion_requests(user_id)
values ('REPLACE_WITH_PASSENGER_UUID'::uuid) returning id,status,requested_at;
select id,status from public.data_deletion_requests
where user_id='REPLACE_WITH_PASSENGER_UUID'::uuid;
-- Expected: one own request.
select set_config('request.jwt.claim.sub','REPLACE_WITH_ADMIN_UUID',true);
select id,status from public.data_deletion_requests
where user_id='REPLACE_WITH_PASSENGER_UUID'::uuid;
-- Expected: admin can read the request.
select set_config('request.jwt.claim.sub','REPLACE_WITH_OTHER_PASSENGER_UUID',true);
select id,status from public.data_deletion_requests
where user_id='REPLACE_WITH_PASSENGER_UUID'::uuid;
-- Expected: zero rows for a different non-admin user.
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_PASSENGER_UUID',true);
insert into public.data_deletion_requests(user_id)
values ('REPLACE_WITH_PASSENGER_UUID'::uuid);
insert into public.data_deletion_requests(user_id)
values ('REPLACE_WITH_PASSENGER_UUID'::uuid);
-- Expected: the second open request is rejected by the unique partial index.
rollback;

-- Step 12: the sixth request in a 15-minute window is rejected by the database.
-- Use a fresh passenger with no requests in the preceding 15 minutes.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_RATE_LIMIT_TEST_PASSENGER_UUID',true);
select public.create_request('REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,'Yaoundé',now()+interval '1 day',1,null,'test 1');
select public.create_request('REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,'Yaoundé',now()+interval '2 days',1,null,'test 2');
select public.create_request('REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,'Yaoundé',now()+interval '3 days',1,null,'test 3');
select public.create_request('REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,'Yaoundé',now()+interval '4 days',1,null,'test 4');
select public.create_request('REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,'Yaoundé',now()+interval '5 days',1,null,'test 5');
select public.create_request('REPLACE_WITH_ACTIVE_PICKUP_POINT_UUID'::uuid,'Yaoundé',now()+interval '6 days',1,null,'test 6');
-- Expected: the first five succeed; the sixth receives the French rate-limit error.
rollback;
