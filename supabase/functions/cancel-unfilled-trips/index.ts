import { createClient } from 'npm:@supabase/supabase-js@2';
import { fetchWithTimeout } from '../_shared/http.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const secret = Deno.env.get('CRON_SECRET');
  const auth = request.headers.get('Authorization');
  if (!secret || auth !== `Bearer ${secret}`) return json({ error: 'unauthorized' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return json({ error: 'server_configuration_error' }, 500);

  const supabase = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: fetchWithTimeout },
  });
  const { data, error } = await supabase.rpc('cancel_unfilled_trips');
  if (error) {
    console.error('Scheduled trip cancellation failed.', error.code ?? 'unknown_error');
    return json({ error: 'trip_cancellation_failed' }, 500);
  }
  return json({ cancelledTrips: data ?? 0 });
});
