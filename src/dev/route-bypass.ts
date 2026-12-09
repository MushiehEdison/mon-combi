// DEV-BYPASS: remove before launch
import type { RouteMode } from '@/services/getRoute';
import {
  fetchOpenRouteServiceRoute,
  OpenRouteServiceError,
  type OpenRouteServiceFailureKind,
  type OpenRouteServiceResponse,
} from '@/services/openrouteservice-provider';
import type { MapCoordinate } from '@/features/map/types';
import { isDevBypassActive } from './auth-bypass';

export type DevRouteFallbackReason = OpenRouteServiceFailureKind | 'no_key' | 'no_real_session';

export class DevBypassRouteError extends Error {
  constructor(readonly reason: DevRouteFallbackReason, readonly status?: number) {
    super(reason);
    this.name = 'DevBypassRouteError';
  }
}

export async function fetchDevBypassRoute(
  coordinates: MapCoordinate[],
  mode: RouteMode,
  signal?: AbortSignal,
): Promise<OpenRouteServiceResponse> {
  if (!isDevBypassActive()) throw new DevBypassRouteError('no_real_session');
  const apiKey = process.env.EXPO_PUBLIC_DEV_ORS_KEY?.trim();
  if (!apiKey) throw new DevBypassRouteError('no_key');
  try {
    return await fetchOpenRouteServiceRoute(coordinates, mode, apiKey, signal);
  } catch (error) {
    if (error instanceof OpenRouteServiceError) throw new DevBypassRouteError(error.kind, error.status);
    throw error;
  }
}

export function getDevRouteFallbackReason(error: unknown, status?: number): DevRouteFallbackReason {
  if (status === 401 || status === 403) return 'no_real_session';
  if (status !== undefined) return 'http_status';
  if (error instanceof DevBypassRouteError) return error.reason;
  if (error instanceof OpenRouteServiceError) return error.kind;
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) return 'timeout';
  return 'network_error';
}

export function logDevRouteFallback(reason: DevRouteFallbackReason, status?: number): void {
  if (!__DEV__) return;
  const statusText = status === undefined ? '' : ` (HTTP ${status})`;
  console.log(`[routing] fallback: ${reason}${statusText}`);
}
