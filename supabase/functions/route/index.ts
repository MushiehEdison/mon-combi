import { createClient } from 'npm:@supabase/supabase-js@2';
import { routeWithOpenRouteService, type RouteMode } from './_shared/routing-provider.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
function validCoordinate(value: unknown): value is { latitude: number; longitude: number } {
  if (typeof value !== 'object' || value === null || !('latitude' in value) || !('longitude' in value)) return false;
  const point = value as { latitude: unknown; longitude: unknown };
  return typeof point.latitude === 'number' && Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90
    && typeof point.longitude === 'number' && Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180;
}
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const authorization = request.headers.get('Authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!token || !url || !anonKey) return json({ error: 'unauthorized' }, 401);
  const client = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: { user }, error: authError } = await client.auth.getUser(token);
  if (authError || !user) return json({ error: 'unauthorized' }, 401);
  let payload: unknown;
  try { payload = await request.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  if (typeof payload !== 'object' || payload === null || !('from' in payload) || !('to' in payload) || !('mode' in payload)) return json({ error: 'invalid_input' }, 400);
  const input = payload as { from: unknown; to: unknown; mode: unknown };
  if (!validCoordinate(input.from) || !validCoordinate(input.to) || (input.mode !== 'walking' && input.mode !== 'driving')) return json({ error: 'invalid_input' }, 400);
  try {
    const result = await routeWithOpenRouteService(input.from, input.to, input.mode as RouteMode, request.signal);
    return json(result);
  } catch {
    // Provider failures stay generic; keys and upstream responses are never returned to callers.
    return json({ error: 'route_unavailable' }, Deno.env.get('ORS_API_KEY') ? 502 : 503);
  }
});
