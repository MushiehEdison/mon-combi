-- Step 11 manual operations. Replace placeholders with real fixture IDs.
-- Never mark an unverified transfer as paid. Keep provider receipts for audit.
-- Before release, set config.payment_manual_mtn_number and
-- config.payment_manual_orange_number to the team's verified receiving numbers.

-- 1) Confirm a payment only after the team has matched the Mobile Money proof.
-- Run as an admin-authenticated user or through a trusted service-role server.
-- select public.mark_payment_paid('REPLACE_WITH_PENDING_PAYMENT_UUID'::uuid);
-- The operation is idempotent and creates the boarding code, audit event and notifications.

-- 2) Create a payout for completed, boarded payments that have not already been allocated.
-- The function calculates amount from each payment's server-computed driver_net.
-- select public.create_driver_payout(
--   'REPLACE_WITH_DRIVER_UUID'::uuid,
--   array['REPLACE_WITH_PAYMENT_UUID'::uuid,'REPLACE_WITH_ANOTHER_PAYMENT_UUID'::uuid],
--   'mtn_momo',
--   'REFERENCE_DU_VERSEMENT'
-- );

-- 3) After the team has sent the payout, mark it as paid. This sets paid_at and is idempotent.
-- select public.mark_payout_paid('REPLACE_WITH_PAYOUT_UUID'::uuid);

-- 4) A trip-cancellation refund is never executed automatically. Review flagged events:
-- select p.id,p.amount,p.method,e.payload,e.created_at
-- from public.payment_events e join public.payments p on p.id=e.payment_id
-- where e.event_type='refund_required'
-- order by e.created_at desc;
