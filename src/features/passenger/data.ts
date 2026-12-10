import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Database, Json } from '@/types/database';
import { supabase } from '@/services/supabase';
import { fetchWithOfflineCache } from '@/services/offline-cache';
// DEV-BYPASS: remove before launch
import { DEMO_CONFIG, DEMO_PICKUP_POINTS, getDemoNearestPoints } from '@/dev/auth-bypass';
import { useSession } from '@/providers/SessionProvider';
import type { MapCoordinate } from '@/features/map/types';
import type { City } from './search-state';

type PickupRow = Database['public']['Tables']['pickup_points']['Row'];
type NearestRow = Database['public']['Functions']['nearest_points']['Returns'][number];
export type PickupPoint = PickupRow & { coordinate: MapCoordinate };
export type NearestResult = NearestRow & {
  landmark: string | null;
  service: 'pro' | 'partage' | 'cargo';
  total_amount: number;
  rating_avg?: number;
  rating_count?: number;
};

function coordinateFromLocation(location: unknown): MapCoordinate | null {
  if (typeof location !== 'object' || location === null || !('coordinates' in location)) return null;
  const coordinates = (location as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2 || typeof coordinates[0] !== 'number' || typeof coordinates[1] !== 'number') return null;
  return { longitude: coordinates[0], latitude: coordinates[1] };
}

export function useConfig() {
  // DEV-BYPASS: remove before launch
  const { fakeSession } = useSession();
  const [offline, setOffline] = useState(false);
  const query = useQuery({ queryKey: ['config'], staleTime: 5 * 60_000, queryFn: async () => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return DEMO_CONFIG;
    const database = supabase;
    if (!database) throw new Error('supabase_configuration');
    const result = await fetchWithOfflineCache('config', async () => {
      const { data, error } = await database.from('config').select('key,value');
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((row) => [row.key, row.value as Json]));
    });
    setOffline(result.offline);
    return result.value;
  } });
  return { ...query, offline };
}

export function usePickupPoints() {
  // DEV-BYPASS: remove before launch
  const { fakeSession } = useSession();
  const [offline, setOffline] = useState(false);
  const query = useQuery({ queryKey: ['pickup-points'], staleTime: 5 * 60_000, queryFn: async ({ signal }) => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return DEMO_PICKUP_POINTS;
    const database = supabase;
    if (!database) throw new Error('supabase_configuration');
    const result = await fetchWithOfflineCache('pickup-points', async () => {
      const { data, error } = await database.from('pickup_points').select('*').eq('active', true).abortSignal(signal);
      if (error) throw error;
      return (data ?? []).flatMap((row): PickupPoint[] => { const coordinate = coordinateFromLocation(row.location); return coordinate ? [{ ...row, coordinate }] : []; });
    });
    setOffline(result.offline);
    return result.value;
  } });
  return { ...query, offline };
}

export function useNearestPoints(params: { origin: MapCoordinate | null; destinationCity: City | null; from: string; to: string; seats: number; enabled: boolean }) {
  // DEV-BYPASS: remove before launch
  const { fakeSession } = useSession();
  return useQuery({
    queryKey: ['nearest-points', params.origin?.latitude, params.origin?.longitude, params.destinationCity, params.from, params.to, params.seats],
    enabled: params.enabled && Boolean(params.origin && params.destinationCity) && Boolean(fakeSession || supabase),
    staleTime: 30_000,
    queryFn: async ({ signal }): Promise<NearestResult[]> => {
      // DEV-BYPASS: remove before launch
      if (fakeSession) return (getDemoNearestPoints(params.destinationCity) as NearestResult[]).map(result => ({
        ...result,
        rating_avg: 4.8,
        rating_count: 12,
      }));
      if (!supabase || !params.origin || !params.destinationCity) throw new Error('search_not_ready');
      const { data, error } = await supabase.rpc('nearest_points', {
        p_lat: params.origin.latitude, p_lng: params.origin.longitude, p_destination_city: params.destinationCity,
        p_from_time: params.from, p_to_time: params.to, p_seats: params.seats,
      }).abortSignal(signal);
      if (error) throw error;
      const rows = data ?? [];
      if (!rows.length) return [];
      const pointIds = [...new Set(rows.map((row) => row.point_id))];
      const tripIds = [...new Set(rows.map((row) => row.trip_id))];
      const [pointsResponse, tripsResponse, totalsResponse, ratingsResponse] = await Promise.all([
        supabase.from('pickup_points').select('id,landmark').in('id', pointIds).abortSignal(signal),
        supabase.from('trips').select('id,service').in('id', tripIds).abortSignal(signal),
        supabase.rpc('get_trip_price_totals', { p_trip_ids: tripIds, p_seats: params.seats }).abortSignal(signal),
        supabase.rpc('get_public_trip_ratings', { p_trip_ids: tripIds }).abortSignal(signal),
      ]);
      if (pointsResponse.error) throw pointsResponse.error;
      if (tripsResponse.error) throw tripsResponse.error;
      if (totalsResponse.error) throw totalsResponse.error;
      if (ratingsResponse.error) throw ratingsResponse.error;
      const landmarks = new Map((pointsResponse.data ?? []).map((point) => [point.id, point.landmark]));
      const services = new Map((tripsResponse.data ?? []).map((trip) => [trip.id, trip.service]));
      const totals = new Map((totalsResponse.data ?? []).map(row => [row.trip_id, row.total_amount]));
      const ratings = new Map((ratingsResponse.data ?? []).map(row => [row.trip_id, row]));
      return rows.flatMap((row): NearestResult[] => {
        const service = services.get(row.trip_id) ?? 'partage';
        const total_amount = totals.get(row.trip_id);
        if (service === 'cargo') return [];
        if (total_amount === undefined) throw new Error('trip_quote_unavailable');
        const rating = ratings.get(row.trip_id);
        return [{ ...row, landmark: landmarks.get(row.point_id) ?? null, service, total_amount, rating_avg: rating?.rating_avg, rating_count: rating?.rating_count }];
      });
    },
  });
}
