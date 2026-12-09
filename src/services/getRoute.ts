import type { MapCoordinate } from '@/features/map/types';
import { distanceInKilometers } from '@/features/map/points';
import { supabase } from './supabase';
import { decodeRouteGeometry, isValidRouteCoordinates, routeCacheKey, type RouteOption, type RouteStep } from './route-geometry';
// DEV-BYPASS: remove before launch
import { isDevBypassActive } from '@/dev/auth-bypass';
// DEV-BYPASS: remove before launch
import { DevBypassRouteError, fetchDevBypassRoute, getDevRouteFallbackReason, logDevRouteFallback } from '@/dev/route-bypass';

export type RouteMode = 'walking' | 'driving';
export type RouteResult = RouteOption & { alternatives: RouteOption[]; approximate: boolean };
const CACHE_DURATION_MS = 5 * 60_000;
const MAX_CACHED_ROUTES = 200;
const routeCache = new Map<string, { result: RouteResult; expiresAt: number }>();
const inFlightRoutes = new Map<string, Promise<RouteResult>>();

/** Authenticated route lookup. Provider or network failures remain visibly approximate. */
export async function getRoute(from: MapCoordinate, to: MapCoordinate, mode: RouteMode, signal?: AbortSignal, stops: readonly MapCoordinate[] = []): Promise<RouteResult> {
  const coordinates = [from, ...stops, to];
  if (!isValidRouteCoordinates(coordinates)) throw new TypeError('invalid_route_coordinates');
  const straightDistance = coordinates.slice(1).reduce((total, coordinate, index) =>
    total + distanceInKilometers(coordinates[index], coordinate) * 1000, 0);
  const fallback: RouteResult = { coordinates, distanceMeters: straightDistance, durationSeconds: 0, steps: [], alternatives: [], approximate: true };
  // DEV-BYPASS: remove before launch
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  // DEV-BYPASS: remove before launch
  const devBypass = isDevBypassActive();
  const key = routeCacheKey(coordinates, `${mode}:${devBypass ? 'dev' : 'edge'}`);
  const cached = routeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.result;
  if (cached) routeCache.delete(key);
  const pending = inFlightRoutes.get(key);
  if (pending) {
    try {
      const result = await pending;
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      return result;
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (error instanceof DOMException && error.name === 'AbortError') return fetchRoute(coordinates, mode, signal, fallback, key, devBypass);
      throw error;
    }
  }
  const request = fetchRoute(coordinates, mode, signal, fallback, key, devBypass);
  inFlightRoutes.set(key, request);
  try {
    return await request;
  } finally {
    inFlightRoutes.delete(key);
  }
}

async function fetchRoute(
  coordinates: MapCoordinate[],
  mode: RouteMode,
  signal: AbortSignal | undefined,
  fallback: RouteResult,
  key: string,
  devBypass: boolean,
): Promise<RouteResult> {
  try {
    let data: unknown;
    if (devBypass) {
      // DEV-BYPASS: remove before launch
      data = await fetchDevBypassRoute(coordinates, mode, signal);
    } else {
      if (!supabase) {
        // DEV-BYPASS: remove before launch
        logDevRouteFallback('no_real_session');
        return fallback;
      }
      const response = await supabase.functions.invoke('route', { body: { coordinates, mode }, signal });
      if (response.error) {
        const status = getHttpStatus(response.error);
        // DEV-BYPASS: remove before launch
        logDevRouteFallback(getDevRouteFallbackReason(response.error, status), status);
        return fallback;
      }
      data = response.data;
    }

    const result = parseRouteResult(data);
    if (!result) {
      // DEV-BYPASS: remove before launch
      logDevRouteFallback('parse_error');
      return fallback;
    }
    if (routeCache.size >= MAX_CACHED_ROUTES) {
      const oldest = routeCache.keys().next().value;
      if (oldest) routeCache.delete(oldest);
    }
    routeCache.set(key, { result, expiresAt: Date.now() + CACHE_DURATION_MS });
    return result;
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    // DEV-BYPASS: remove before launch
    const status = error instanceof DevBypassRouteError ? error.status : undefined;
    logDevRouteFallback(getDevRouteFallbackReason(error, status), status);
    return fallback;
  }
}

function parseRouteResult(data: unknown): RouteResult | null {
  if (typeof data !== 'object' || data === null
    || !('distanceMeters' in data) || typeof data.distanceMeters !== 'number' || !Number.isFinite(data.distanceMeters) || data.distanceMeters < 0
    || !('durationSeconds' in data) || typeof data.durationSeconds !== 'number' || !Number.isFinite(data.durationSeconds) || data.durationSeconds < 0) return null;
  const decoded = decodeRouteGeometry('coordinates' in data ? data.coordinates : undefined);
  if (!decoded || decoded.length < 2) return null;
  return {
    coordinates: decoded,
    distanceMeters: data.distanceMeters,
    durationSeconds: data.durationSeconds,
    steps: parseSteps('steps' in data ? data.steps : undefined),
    alternatives: parseAlternatives('alternatives' in data ? data.alternatives : undefined),
    approximate: false,
  };
}

function getHttpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('context' in error)) return undefined;
  const context = error.context;
  return typeof context === 'object' && context !== null && 'status' in context
    && typeof context.status === 'number' ? context.status : undefined;
}

function parseSteps(value: unknown): RouteStep[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((step): RouteStep[] => {
    if (typeof step !== 'object' || step === null) return [];
    const candidate = step as Partial<RouteStep>;
    if (typeof candidate.instruction !== 'string' || typeof candidate.streetName !== 'string'
      || typeof candidate.distanceMeters !== 'number' || !Number.isFinite(candidate.distanceMeters) || candidate.distanceMeters < 0
      || typeof candidate.durationSeconds !== 'number' || !Number.isFinite(candidate.durationSeconds) || candidate.durationSeconds < 0
      || typeof candidate.maneuverType !== 'string') return [];
    return [candidate as RouteStep];
  });
}

function parseAlternatives(value: unknown): RouteOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((route): RouteOption[] => {
    if (typeof route !== 'object' || route === null) return [];
    const candidate = route as Partial<RouteOption>;
    const coordinates = decodeRouteGeometry(candidate.coordinates);
    if (!coordinates || typeof candidate.distanceMeters !== 'number' || !Number.isFinite(candidate.distanceMeters) || candidate.distanceMeters < 0
      || typeof candidate.durationSeconds !== 'number' || !Number.isFinite(candidate.durationSeconds) || candidate.durationSeconds < 0) return [];
    return [{
      coordinates,
      distanceMeters: candidate.distanceMeters,
      durationSeconds: candidate.durationSeconds,
      steps: parseSteps(candidate.steps),
    }];
  });
}
