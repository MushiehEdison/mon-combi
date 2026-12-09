import {
  fetchOpenRouteServiceRoute,
  type OpenRouteServiceMode,
  type OpenRouteServiceResponse,
  type RoutingCoordinate,
} from '../../../../src/services/openrouteservice-provider.ts';

export type RouteMode = OpenRouteServiceMode;
export type RouteResponse = OpenRouteServiceResponse;

/** Server adapter keeps the provider secret out of the application bundle. */
export async function routeWithOpenRouteService(
  coordinates: RoutingCoordinate[],
  mode: RouteMode,
  signal?: AbortSignal,
): Promise<RouteResponse> {
  const key = Deno.env.get('ORS_API_KEY');
  if (!key) throw new Error('ROUTING_KEY_MISSING');
  return fetchOpenRouteServiceRoute(coordinates, mode, key, signal);
}
