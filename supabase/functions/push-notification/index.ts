import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const expoPushUrl = 'https://exp.host/--/api/v2/push/send';
const batchSize = 100;

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const expected = Deno.env.get('EXPO_PUSH_WEBHOOK_SECRET');
  if (!expected || request.headers.get('authorization') !== `Bearer ${expected}`) {
    return new Response('Unauthorized', { status: 401, headers: cors });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Push delivery is missing Supabase server configuration.');
    return new Response('Server configuration error', { status: 500, headers: cors });
  }

  let payload: { type?: string; record?: { id?: string; user_id?: string; title?: string; body?: string; data?: Record<string, unknown> } };
  try {
    payload = await request.json();
  } catch (error) {
    console.error('Push webhook payload could not be parsed.', error);
    return new Response('Invalid webhook payload', { status: 400, headers: cors });
  }
  const notification = payload.record;
  if (payload.type !== 'INSERT' || !notification?.id || !notification.user_id || !notification.title || !notification.body) {
    return new Response('Invalid webhook payload', { status: 400, headers: cors });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: tokens, error: tokenError } = await admin
    .from('push_tokens')
    .select('id,token')
    .eq('user_id', notification.user_id);
  if (tokenError) {
    console.error('Push tokens could not be loaded.', tokenError);
    return new Response('Push token lookup failed', { status: 500, headers: cors });
  }
  if (!tokens?.length) {
    return Response.json({ sent: 0 }, { headers: cors });
  }

  const invalidTokenIds: string[] = [];
  for (let offset = 0; offset < tokens.length; offset += batchSize) {
    const batch = tokens.slice(offset, offset + batchSize);
    const response = await fetch(expoPushUrl, {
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
    if (!response.ok) {
      console.error(`Expo push service returned HTTP ${response.status}.`);
      return new Response('Push delivery failed', { status: 502, headers: cors });
    }

    const result = await response.json() as {
      data?: Array<{ status?: string; details?: { error?: string } }>;
    };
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
      console.error('Invalid push tokens could not be removed.', error);
      return new Response('Invalid push token cleanup failed', { status: 500, headers: cors });
    }
  }

  return Response.json({ sent: tokens.length }, { headers: cors });
});
