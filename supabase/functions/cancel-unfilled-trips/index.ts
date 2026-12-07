import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (request: Request) => {
  const secret = Deno.env.get('CRON_SECRET');
  const auth = request.headers.get('Authorization');
  if (!secret || auth !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return new Response('Server configuration error', { status: 500 });

  const supabase = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await supabase.rpc('cancel_unfilled_trips');
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ cancelledTrips: data ?? 0 });
});
