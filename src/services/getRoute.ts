import type { MapCoordinate } from '@/features/map/types';
import { distanceInKilometers } from '@/features/map/points';
import { supabase } from './supabase';

export type RouteMode = 'walking' | 'driving';
export type RouteResult = { coordinates: MapCoordinate[]; distanceMeters: number; durationSeconds: number | null; approximate: boolean };

/** Authenticated route lookup. On provider, key, or network failure, keep a usable straight-line preview. */
export async function getRoute(from: MapCoordinate, to: MapCoordinate, mode: RouteMode, signal?: AbortSignal): Promise<RouteResult> {
  const straightDistance = distanceInKilometers(from, to) * 1000;
  const estimatedRoadDistance = straightDistance * (mode === 'driving' ? 1.35 : 1.15);
  const metersPerSecond = mode === 'driving' ? 30_000 / 3_600 : 4_000 / 3_600;
  const fallback: RouteResult = { coordinates: [from, to], distanceMeters: straightDistance, durationSeconds: Math.ceil(estimatedRoadDistance / metersPerSecond), approximate: true };
  if (!supabase || signal?.aborted) return fallback;
  try {
    const { data, error } = await supabase.functions.invoke('route', { body: { from, to, mode }, signal });
    if (error || !data || !Array.isArray(data.coordinates) || typeof data.distanceMeters !== 'number' || typeof data.durationSeconds !== 'number') return fallback;
    const coordinates = data.coordinates.flatMap((item: unknown): MapCoordinate[] => {
      if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'number' || typeof item[1] !== 'number') return [];
      return [{ longitude: item[0], latitude: item[1] }];
    });
    if (coordinates.length < 2) return fallback;
    return { coordinates, distanceMeters: data.distanceMeters, durationSeconds: data.durationSeconds, approximate: false };
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    return fallback;
  }
}
