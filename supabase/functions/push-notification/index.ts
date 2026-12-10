import { createClient } from 'npm:@supabase/supabase-js@2';
import { fetchWithTimeout, readTextWithLimit } from '../_shared/http.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const expoPushUrl = 'https://exp.host/--/api/v2/push/send';
const batchSize = 100;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405);
  const expected = Deno.env.get('EXPO_PUSH_WEBHOOK_SECRET');
  if (!expected || request.headers.get('authorization') !== `Bearer ${expected}`) {
    console.info('Push webhook authentication check: HTTP 401.');
    return response({ error: 'unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Push delivery is missing Supabase server configuration.');
    return response({ error: 'server_configuration_error' }, 500);
  }

  let payload: { type?: string; record?: { id?: string; user_id?: string; title?: string; body?: string; data?: Record<string, unknown> } };
  try {
    const rawBody = await readTextWithLimit(request, 65_536);
    if (rawBody === null) return response({ error: 'invalid_webhook_payload' }, 413);
    payload = JSON.parse(rawBody);
  } catch {
    return response({ error: 'invalid_webhook_payload' }, 400);
  }
  const notification = payload.record;
  if (payload.type !== 'INSERT' || !notification?.id || !uuidPattern.test(notification.id)
    || !notification.user_id || !uuidPattern.test(notification.user_id)
    || typeof notification.title !== 'string' || !notification.title.trim() || notification.title.length > 200
    || typeof notification.body !== 'string' || !notification.body.trim() || notification.body.length > 2000
    || (notification.data !== undefined && (typeof notification.data !== 'object' || notification.data === null || Array.isArray(notification.data)))) {
    return response({ error: 'invalid_webhook_payload' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: fetchWithTimeout },
  });
  const rawCategory = notification.data?.category;
  const category = rawCategory === 'requests' || rawCategory === 'trips' || rawCategory === 'payments' || rawCategory === 'news'
    ? rawCategory
    : 'news';
  const { data: preferences, error: preferencesError } = await admin
    .from('notification_preferences')
    .select(category)
    .eq('user_id', notification.user_id)
    .maybeSingle();
  if (preferencesError) {
    console.error('Push preference lookup failed.', preferencesError.code ?? 'unknown_error');
    return response({ error: 'push_preference_lookup_failed' }, 500);
  }
  if (!preferences?.[category]) {
    console.info('Push webhook completed: HTTP 200; category disabled by user.');
    return response({ sent: 0, skipped: 'preference_disabled' });
  }
  const { data: tokens, error: tokenError } = await admin
    .from('push_tokens')
    .select('id,token')
    .eq('user_id', notification.user_id);
  if (tokenError) {
    console.error('Push token lookup failed.', tokenError.code ?? 'unknown_error');
    return response({ error: 'push_token_lookup_failed' }, 500);
  }
  if (!tokens?.length) {
    console.info('Push webhook completed: HTTP 200; no registered devices.');
    return response({ sent: 0 });
  }

  const invalidTokenIds: string[] = [];
  for (let offset = 0; offset < tokens.length; offset += batchSize) {
    const batch = tokens.slice(offset, offset + batchSize);
    let pushResponse: Response;
    try {
      pushResponse = await fetchWithTimeout(expoPushUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        accept: 'application/json',
        'accept-encoding': 'gzip, deflate',
      },
      body: JSON.stringify(batch.map(entry => ({
        to: entry.token,
        title: notification.title,
        body: notification.body,
        sound: 'default',
        channelId: 'default',
        data: { ...(notification.data ?? {}), notification_id: notification.id },
      }))),
    });
    } catch (error) {
      console.error('Expo push service request failed.', error instanceof Error ? error.name : 'unknown_error');
      return response({ error: 'push_delivery_failed' }, 502);
    }
    if (!pushResponse.ok) {
      console.error(`Expo push service returned HTTP ${pushResponse.status}.`);
      return response({ error: 'push_delivery_failed' }, 502);
    }

    let result: { data?: Array<{ status?: string; details?: { error?: string } }> };
    try {
      result = await pushResponse.json();
    } catch {
      console.error('Expo push service returned an invalid response.');
      return response({ error: 'push_response_invalid' }, 502);
    }
    for (const [index, ticket] of (result.data ?? []).entries()) {
      const token = batch[index];
      if (token && ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
        invalidTokenIds.push(token.id);
      }
    }
  }

  if (invalidTokenIds.length) {
    const { error } = await admin.from('push_tokens').delete().in('id', invalidTokenIds);
    if (error) {
      console.error('Invalid push token cleanup failed.', error.code ?? 'unknown_error');
      return response({ error: 'push_token_cleanup_failed' }, 500);
    }
  }

  console.info(`Push webhook completed: HTTP 200; ${tokens.length} device(s) processed.`);
  return response({ sent: tokens.length });
});
