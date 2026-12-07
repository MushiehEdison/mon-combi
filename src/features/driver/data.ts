import { AppState } from 'react-native';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/providers/SessionProvider';
import { supabase } from '@/services/supabase';
import type { DriverRequestFeedItem, DriverTripItem, DriverTripPassenger, ServiceType } from '@/types/database';
import { stopDriverTracking } from '@/services/live-tracking';
import { fetchWithOfflineCache } from '@/services/offline-cache';

export function useDriverProfile() {
  const { user } = useSession();
  return useQuery({ queryKey: ['driver-profile', user?.id], enabled: Boolean(supabase && user), queryFn: async ({ signal }) => {
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('driver_profiles').select('*').eq('user_id', user.id).abortSignal(signal).maybeSingle();
    if (error) throw error;
    return data;
  } });
}

export function useDriverVehicle() {
  const { user } = useSession();
  return useQuery({ queryKey: ['driver-vehicle', user?.id], enabled: Boolean(supabase && user), queryFn: async ({ signal }) => {
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('vehicles').select('*').eq('driver_id', user.id).order('created_at', { ascending: false }).limit(1).abortSignal(signal).maybeSingle();
    if (error) throw error;
    return data;
  } });
}

export function useDriverDocuments() {
  const { user } = useSession();
  return useQuery({ queryKey: ['driver-documents', user?.id], enabled: Boolean(supabase && user), queryFn: async ({ signal }) => {
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('documents').select('*').eq('driver_id', user.id).order('created_at', { ascending: false }).abortSignal(signal);
    if (error) throw error;
    return data ?? [];
  } });
}

export function useDriverTrips(past = false) {
  const { user } = useSession(); const client = useQueryClient(); const [offline, setOffline] = useState(false);
  const query = useQuery({ queryKey: ['driver-trips', user?.id, past], enabled: Boolean(supabase && user), queryFn: async ({ signal }): Promise<DriverTripItem[]> => {
    const database = supabase;
    if (!database) throw new Error('supabase_configuration');
    const result = await fetchWithOfflineCache(`driver-trips.${user?.id}.${past ? 'past' : 'future'}`, async () => {
      const { data, error } = await database.rpc('get_driver_trips', { p_past: past }).abortSignal(signal);
      if (error) throw error; return data ?? [];
    });
    setOffline(result.offline);
    return result.value;
  } });
  const tripIds = useMemo(() => (query.data ?? []).slice(0, 20).map((trip) => trip.id), [query.data]);
  useEffect(() => {
    if (!supabase || !user) return;
    let channel = supabase.channel(`driver-trips-${past ? 'past' : 'future'}-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `driver_id=eq.${user.id}` }, () => {
        void client.invalidateQueries({ queryKey: ['driver-trips', user.id] });
      });
    if (!past) {
      for (const tripId of tripIds) {
        channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'requests', filter: `trip_id=eq.${tripId}` }, () => {
          void client.invalidateQueries({ queryKey: ['driver-trips', user.id, false] });
          void client.invalidateQueries({ queryKey: ['driver-passengers', tripId] });
        });
      }
    }
    channel.subscribe();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void client.invalidateQueries({ queryKey: ['driver-trips', user.id] }); });
    return () => { listener.remove(); void supabase?.removeChannel(channel); };
  }, [client, user, past, tripIds]);
  return { ...query, offline };
}

export function useDriverTripPassengers(tripId: string | undefined) {
  return useQuery({ queryKey: ['driver-passengers', tripId], enabled: Boolean(supabase && tripId), queryFn: async ({ signal }): Promise<DriverTripPassenger[]> => {
    if (!supabase || !tripId) throw new Error('trip_required');
    const { data, error } = await supabase.rpc('get_driver_trip_passengers', { p_trip_id: tripId }).abortSignal(signal);
    if (error) throw error; return data ?? [];
  } });
}

export function useDriverRequestFeed(coordinate: { latitude: number; longitude: number } | null, enabled: boolean) {
  const { user } = useSession();
  const latitudeBucket = coordinate ? Math.round(coordinate.latitude * 100) / 100 : null;
  const longitudeBucket = coordinate ? Math.round(coordinate.longitude * 100) / 100 : null;
  const query = useQuery({ queryKey: ['driver-requests', user?.id, latitudeBucket, longitudeBucket], enabled: Boolean(supabase && user && coordinate && enabled), staleTime: 30_000, refetchInterval: enabled ? 30_000 : false, queryFn: async ({ signal }): Promise<DriverRequestFeedItem[]> => {
    if (!supabase || !coordinate) throw new Error('location_required');
    const { data, error } = await supabase.rpc('driver_requests_feed', { p_driver_lat: coordinate.latitude, p_driver_lng: coordinate.longitude, p_radius_meters: 100000 }).abortSignal(signal);
    if (error) throw error; return data ?? [];
  } });
  return query;
}

export async function publishDriverTrip(input: { service: ServiceType; originPointId: string; destinationCity: string; departAt: string; seats: number; price: number }) {
  if (!supabase) throw new Error('supabase_configuration');
  const { data, error } = await supabase.rpc('driver_publish_trip', { p_service: input.service, p_origin_point_id: input.originPointId, p_destination_city: input.destinationCity, p_depart_at: input.departAt, p_seats_offered: input.seats, p_price: input.price });
  if (error) throw error; return data;
}

export async function driverAction(action: 'accept_request' | 'decline_request' | 'driver_arrived' | 'validate_boarding' | 'start_trip' | 'complete_trip' | 'cancel_trip', args: { p_request_id?: string; p_trip_id?: string; p_code?: string }) {
  if (!supabase) throw new Error('supabase_configuration');
  if (action === 'accept_request') { const { data, error } = await supabase.rpc(action, { p_request_id: args.p_request_id!, p_trip_id: args.p_trip_id! }); if (error) throw error; return data; }
  if (action === 'decline_request') { const { data, error } = await supabase.rpc(action, { p_request_id: args.p_request_id! }); if (error) throw error; return data; }
  if (action === 'validate_boarding') { const { data, error } = await supabase.rpc(action, { p_trip_id: args.p_trip_id!, p_code: args.p_code! }); if (error) throw error; return data; }
  if (action === 'driver_arrived') { const { error } = await supabase.rpc(action, { p_trip_id: args.p_trip_id! }); if (error) throw error; return null; }
  if (action === 'start_trip') { const { data, error } = await supabase.rpc(action, { p_trip_id: args.p_trip_id! }); if (error) throw error; return data; }
  if (action === 'complete_trip') {
    const { data, error } = await supabase.rpc(action, { p_trip_id: args.p_trip_id! });
    if (error) throw error;
    await stopDriverTracking(args.p_trip_id);
    return data;
  }
  const { data, error } = await supabase.rpc(action, { p_trip_id: args.p_trip_id! });
  if (error) throw error;
  await stopDriverTracking(args.p_trip_id);
  return data;
}
