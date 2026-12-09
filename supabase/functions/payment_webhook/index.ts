import { createClient } from 'npm:@supabase/supabase-js@2';
import { CampayProvider } from '../_shared/payment-provider.ts';
import { fetchWithTimeout, readTextWithLimit } from '../_shared/http.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async request => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 65_536) return json({ error: 'invalid_payload' }, 413);
  const secret = Deno.env.get('PAYMENT_WEBHOOK_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || !supabaseUrl || !serviceRoleKey) {
    console.error('Payment webhook server configuration is incomplete.');
    return json({ error: 'server_configuration_error' }, 500);
  }
  let rawBody: string | null;
  try {
    rawBody = await readTextWithLimit(request, 65_536);
  } catch {
    return json({ error: 'invalid_payload' }, 400);
  }
  if (rawBody === null) return json({ error: 'invalid_payload' }, 413);
  const signature = request.headers.get('x-payment-signature')?.replace(/^sha256=/i, '') ?? '';
  const provider = new CampayProvider();
  if (!await provider.verifyWebhook(rawBody, signature, secret)) return json({ error: 'invalid_signature' }, 401);

  let payload: unknown;
  try { payload = JSON.parse(rawBody); } catch { return json({ error: 'invalid_payload' }, 400); }
  const event = provider.parseWebhook(payload);
  if (!event) return json({ error: 'invalid_event' }, 400);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: fetchWithTimeout },
  });
  const { data: payment, error: paymentError } = await admin
    .from('payments')
    .select('id,status')
    .eq('provider_reference', event.reference)
    .maybeSingle();
  if (paymentError) {
    console.error('Payment lookup by provider reference failed.', paymentError.code ?? 'unknown_error');
    return json({ error: 'payment_lookup_failed' }, 500);
  }
  if (!payment) return json({ error: 'unknown_provider_reference' }, 404);

  const { data: duplicate, error: duplicateError } = await admin
    .from('payment_events')
    .select('id')
    .eq('provider_reference', event.reference)
    .maybeSingle();
  if (duplicateError) {
    console.error('Payment event lookup failed.', duplicateError.code ?? 'unknown_error');
    return json({ error: 'event_lookup_failed' }, 500);
  }
  if (duplicate) return json({ received: true, duplicate: true });

  if (event.status === 'paid') {
    const { data: markedPayment, error } = await admin.rpc('mark_payment_paid', { p_payment_id: payment.id });
    if (error) {
      console.error('Payment confirmation failed.', error.code ?? 'unknown_error');
      return json({ error: 'payment_confirmation_failed' }, 500);
    }
    if (markedPayment?.status !== 'paye') {
      const { error: lateEventError } = await admin.from('payment_events').insert({
        payment_id: payment.id,
        event_type: 'provider_webhook_paid_late',
        provider_reference: event.reference,
        payload: { ...(payload as Record<string, unknown>), manual_refund_required: true },
      });
      if (lateEventError && lateEventError.code !== '23505') {
        console.error('Late payment webhook could not be recorded.', lateEventError.code ?? 'unknown_error');
        return json({ error: 'late_event_record_failed' }, 500);
      }
      return json({ received: true, latePayment: true });
    }
  } else {
    const { error } = await admin.rpc('fail_payment', { p_payment_id: payment.id, p_reason: 'Échec confirmé par le prestataire.' });
    if (error) {
      console.error('Payment failure could not be recorded.', error.code ?? 'unknown_error');
      return json({ error: 'payment_failure_recording_failed' }, 500);
    }
  }
  const { error: eventError } = await admin.from('payment_events').insert({
    payment_id: payment.id,
    event_type: event.status === 'paid' ? 'provider_webhook_paid' : 'provider_webhook_failed',
    provider_reference: event.reference,
    payload: payload as Record<string, unknown>,
  });
  if (eventError && eventError.code !== '23505') {
    console.error('Payment webhook event could not be recorded.', eventError.code ?? 'unknown_error');
    return json({ error: 'event_record_failed' }, 500);
  }
  return json({ received: true, duplicate: eventError?.code === '23505' });
});
