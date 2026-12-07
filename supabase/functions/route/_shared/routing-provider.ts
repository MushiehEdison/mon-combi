type Coordinate = { latitude: number; longitude: number };
export type RouteMode = 'walking' | 'driving';
type RouteSummary = { coordinates: [number, number][]; distanceMeters: number; durationSeconds: number };

/** Provider adapter: swap this module to use another routing service without changing the function API. */
export async function routeWithOpenRouteService(from: Coordinate, to: Coordinate, mode: RouteMode, signal?: AbortSignal): Promise<RouteSummary> {
  const key = Deno.env.get('ORS_API_KEY');
  if (!key) throw new Error('ROUTING_KEY_MISSING');
  const profile = mode === 'walking' ? 'foot-walking' : 'driving-car';
  const response = await fetch(`https://api.openrouteservice.org/v2/directions/${profile}/geojson`, {
    method: 'POST',
    headers: { Authorization: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ coordinates: [[from.longitude, from.latitude], [to.longitude, to.latitude]] }),
    signal,
  });
  if (!response.ok) throw new Error('ROUTING_PROVIDER_ERROR');
  const payload = await response.json();
  const feature = payload?.features?.[0];
  const summary = feature?.properties?.summary;
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2 || typeof summary?.distance !== 'number' || typeof summary?.duration !== 'number') throw new Error('ROUTING_RESPONSE_INVALID');
  return { coordinates, distanceMeters: summary.distance, durationSeconds: summary.duration };
}
