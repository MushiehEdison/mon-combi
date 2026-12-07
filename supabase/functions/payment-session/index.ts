import { createClient } from 'npm:@supabase/supabase-js@2';
import { ManualProvider, type PaymentMethod, type PaymentStatus } from '../_shared/payment-provider.ts';
import { calculatePaymentSplit } from '../_shared/payment-calculations.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!token || !url || !anonKey) return json({ error: 'unauthorized' }, 401);

  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error: authError } = await client.auth.getUser(token);
  if (authError || !user) return json({ error: 'unauthorized' }, 401);

  let payload: unknown;
  try { payload = await request.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  if (typeof payload !== 'object' || payload === null || !('action' in payload)) return json({ error: 'invalid_input' }, 400);
  const input = payload as { action?: unknown; request_id?: unknown; payment_id?: unknown; method?: unknown; phone?: unknown };
  const provider = new ManualProvider();

  if (input.action === 'initiate') {
    if (typeof input.request_id !== 'string' || (input.method !== 'mtn_momo' && input.method !== 'orange_money') || typeof input.phone !== 'string') {
      return json({ error: 'invalid_input' }, 400);
    }
    const configKey = input.method === 'mtn_momo' ? 'payment_manual_mtn_number' : 'payment_manual_orange_number';
    const { data: config, error: configError } = await client
      .from('config')
      .select('key,value')
      .eq('key', configKey)
      .maybeSingle();
    if (configError) {
      console.error('Manual payment instructions could not be loaded.', configError.message);
      return json({ error: 'payment_instructions_unavailable' }, 503);
    }

    const { data: payment, error } = await client.rpc('start_payment', {
      p_request_id: input.request_id,
      p_method: input.method as PaymentMethod,
      p_phone: input.phone,
    });
    if (error || !payment) {
      console.error('Payment initiation was rejected.', error?.message);
      return json({ error: error?.message ?? 'payment_unavailable' }, 400);
    }
    const split = calculatePaymentSplit(payment.amount, payment.commission_rate);
    if (split.commission !== payment.commission_amount || split.driverNet !== payment.driver_net) {
      console.error('Database and server payment splits do not match.', { paymentId: payment.id });
      return json({ error: 'payment_calculation_mismatch' }, 500);
    }
    const recipientValue = config?.value;
    const recipientPhone = typeof recipientValue === 'string' ? recipientValue : null;
    const initiated = await provider.initiate({
      paymentId: payment.id,
      amount: payment.amount,
      method: input.method,
      payerPhone: payment.payer_phone,
      recipientPhone,
    });
    return json({
      paymentId: payment.id,
      status: payment.status,
      amount: payment.amount,
      createdAt: payment.created_at,
      expiresAt: new Date(new Date(payment.created_at).getTime() + 15 * 60_000).toISOString(),
      instructions: initiated.instructions,
    });
  }

  if (input.action === 'status' && typeof input.payment_id === 'string') {
    const { data, error } = await client.rpc('get_my_payment_state', { p_payment_id: input.payment_id });
    if (error) return json({ error: 'payment_status_unavailable' }, 400);
    const state = data?.[0];
    if (!state) return json({ error: 'payment_not_found' }, 404);
    return json({
      status: await provider.checkStatus(state.status as PaymentStatus),
      createdAt: state.created_at,
      expiresAt: state.expires_at,
      providerReference: state.provider_reference,
    });
  }
  if (input.action === 'instructions' && typeof input.payment_id === 'string') {
    const { data, error } = await client.rpc('get_my_payment_instructions', { p_payment_id: input.payment_id });
    if (error) return json({ error: 'payment_instructions_unavailable' }, 400);
    const payment = data?.[0];
    if (!payment?.payer_phone) return json({ error: 'payment_not_found' }, 404);
    const configKey = payment.method === 'mtn_momo' ? 'payment_manual_mtn_number' : 'payment_manual_orange_number';
    const { data: config, error: configError } = await client.from('config').select('value').eq('key', configKey).maybeSingle();
    if (configError) return json({ error: 'payment_instructions_unavailable' }, 503);
    const initiated = await provider.initiate({
      paymentId: payment.payment_id,
      amount: payment.amount,
      method: payment.method as PaymentMethod,
      payerPhone: payment.payer_phone,
      recipientPhone: typeof config?.value === 'string' ? config.value : null,
    });
    return json({ instructions: initiated.instructions });
  }
  return json({ error: 'invalid_input' }, 400);
});
