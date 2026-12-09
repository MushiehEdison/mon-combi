import { createClient } from 'npm:@supabase/supabase-js@2';
import { routeWithOpenRouteService, type RouteMode, type RouteResponse } from './_shared/routing-provider.ts';
import { fetchWithTimeout, readTextWithLimit } from '../_shared/http.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
type Coordinate = { latitude: number; longitude: number };
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
function validCoordinate(value: unknown): value is Coordinate {
  if (typeof value !== 'object' || value === null || !('latitude' in value) || !('longitude' in value)) return false;
  const point = value as { latitude: unknown; longitude: unknown };
  return typeof point.latitude === 'number' && Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90
    && typeof point.longitude === 'number' && Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180;
}
function validCoordinates(value: unknown): value is Coordinate[] {
  return Array.isArray(value) && value.length >= 2 && value.length <= 10 && value.every(validCoordinate);
}
const routeCache = new Map<string, { result: RouteResponse; expiresAt: number }>();
function cacheRoute(key: string, result: RouteResponse) {
  if (routeCache.size >= 200) {
    const oldest = routeCache.keys().next().value;
    if (oldest) routeCache.delete(oldest);
  }
  routeCache.set(key, { result, expiresAt: Date.now() + 5 * 60_000 });
}
function routeKey(coordinates: readonly { latitude: number; longitude: number }[], mode: RouteMode): string {
  return `${mode}:${coordinates.map(({ latitude, longitude }) => `${latitude.toFixed(4)},${longitude.toFixed(4)}`).join(';')}`;
}
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const authorization = request.headers.get('Authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!token || !url || !anonKey) return json({ error: 'unauthorized' }, 401);
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: fetchWithTimeout },
  });
  const { data: { user }, error: authError } = await client.auth.getUser(token);
  if (authError || !user) return json({ error: 'unauthorized' }, 401);
  let payload: unknown;
  try {
    const rawBody = await readTextWithLimit(request, 16_384);
    if (rawBody === null) return json({ error: 'invalid_input' }, 413);
    payload = JSON.parse(rawBody);
  } catch { return json({ error: 'invalid_json' }, 400); }
  if (typeof payload !== 'object' || payload === null || !('mode' in payload)) return json({ error: 'invalid_input' }, 400);
  const input = payload as { coordinates?: unknown; from?: unknown; to?: unknown; stops?: unknown; mode: unknown };
  if ('stops' in input && !Array.isArray(input.stops)) return json({ error: 'invalid_input' }, 400);
  const coordinates: unknown = Array.isArray(input.coordinates)
    ? input.coordinates
    : Array.isArray(input.stops) ? [input.from, ...input.stops, input.to] : [input.from, input.to];
  if (!validCoordinates(coordinates) || (input.mode !== 'walking' && input.mode !== 'driving')) return json({ error: 'invalid_input' }, 400);
  const key = routeKey(coordinates, input.mode);
  const cached = routeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return json(cached.result);
  if (cached) routeCache.delete(key);
  try {
    const result = await routeWithOpenRouteService(coordinates, input.mode as RouteMode, request.signal);
    cacheRoute(key, result);
    return json(result);
  } catch {
    // Provider failures stay generic; keys and upstream responses are never returned to callers.
    return json({ error: 'route_unavailable' }, Deno.env.get('ORS_API_KEY') ? 502 : 503);
  }
});
