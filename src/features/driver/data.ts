import { AppState } from 'react-native';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/providers/SessionProvider';
import { createRealtimeTopic } from '@/services/realtime-topic';
import { supabase } from '@/services/supabase';
import type { Database, DriverRequestFeedItem, DriverTripItem, DriverTripPassenger, ServiceType } from '@/types/database';
import { stopDriverTracking } from '@/services/live-tracking';
import { fetchWithOfflineCache } from '@/services/offline-cache';
// DEV-BYPASS: remove before launch
import {
  addDemoDriverTrip,
  DEMO_DRIVER_DOCUMENTS,
  DEMO_DRIVER_TRIPS,
  DEMO_DRIVER_VEHICLE,
  getDevBypassSession,
  getDemoDriverRequests,
  getDemoDriverTrips,
  getDemoTripPassengers,
  isDevBypassActive,
  updateDemoRequestStatus,
  updateDemoDriverTrip,
  updateDevDriverProfile,
  useDevBypassStore,
} from '@/dev/auth-bypass';

const simulatedVehicles = new Map<string, typeof DEMO_DRIVER_VEHICLE>();
const simulatedDocuments = new Map<string, typeof DEMO_DRIVER_DOCUMENTS>();

export function getSimulatedDriverVehicle(driverId: string) {
  return simulatedVehicles.get(driverId) ?? { ...DEMO_DRIVER_VEHICLE, driver_id: driverId };
}

export function setSimulatedDriverVehicle(driverId: string, vehicle: typeof DEMO_DRIVER_VEHICLE) {
  simulatedVehicles.set(driverId, vehicle);
}

export function getSimulatedDriverDocuments(driverId: string) {
  return simulatedDocuments.get(driverId) ?? DEMO_DRIVER_DOCUMENTS.map((document) => ({ ...document, driver_id: driverId }));
}

export function setSimulatedDriverDocuments(driverId: string, documents: typeof DEMO_DRIVER_DOCUMENTS) {
  simulatedDocuments.set(driverId, documents);
}

export function useDriverProfile() {
  const { user, fakeSession } = useSession();
  return useQuery({ queryKey: ['driver-profile', user?.id ?? fakeSession?.profile.id], enabled: Boolean(fakeSession || (supabase && user)), queryFn: async ({ signal }) => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return fakeSession.driverProfile;
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('driver_profiles').select('*').eq('user_id', user.id).abortSignal(signal).maybeSingle();
    if (error) throw error;
    return data;
  } });
}

export function useDriverVehicle() {
  const { user, fakeSession } = useSession();
  return useQuery({ queryKey: ['driver-vehicle', user?.id ?? fakeSession?.profile.id], enabled: Boolean(fakeSession || (supabase && user)), queryFn: async ({ signal }) => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return getSimulatedDriverVehicle(fakeSession.profile.id);
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('vehicles').select('*').eq('driver_id', user.id).order('created_at', { ascending: false }).limit(1).abortSignal(signal).maybeSingle();
    if (error) throw error;
    return data;
  } });
}

export function useDriverServicePreferences() {
  const { user, fakeSession } = useSession();
  return useQuery({
    queryKey: ['driver-service-preferences', user?.id ?? fakeSession?.profile.id],
    enabled: Boolean(fakeSession || (supabase && user)),
    queryFn: async ({ signal }) => {
      // DEV-BYPASS: remove before launch
      if (fakeSession) return [];
      if (!supabase || !user) throw new Error('session_required');
      const { data, error } = await supabase.from('driver_service_preferences')
        .select('*')
        .eq('driver_id', user.id)
        .abortSignal(signal);
      if (error) throw error;
      return data ?? [];
    },
  });
}

type DriverVehicleInput = {
  brand: string;
  model: string;
  color: string;
  plate: string;
  seats: number;
  year: number;
  has_ac: boolean;
  photo_url: string;
  vehicle_type: Database['public']['Tables']['vehicles']['Row']['vehicle_type'];
};

export async function saveDriverVehicle(_driverId: string, values: DriverVehicleInput, _vehicleId?: string) {
  if (!supabase) throw new Error('supabase_configuration');
  const { data, error } = await supabase.rpc('save_driver_vehicle', {
    p_brand: values.brand,
    p_model: values.model,
    p_color: values.color,
    p_plate: values.plate,
    p_seats: values.seats,
    p_year: values.year,
    p_has_ac: values.has_ac,
    p_photo_url: values.photo_url,
    p_vehicle_type: values.vehicle_type,
  });
  if (error) throw error;
  return data;
}

export async function changeDriverService(service: 'pro' | 'partage') {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) {
    updateDevDriverProfile({ services: [service] });
    return;
  }
  if (!supabase) throw new Error('supabase_configuration');
  const { error } = await supabase.rpc('change_driver_service', { p_service: service });
  if (error) throw error;
}

export async function saveDriverServicePreferences(input: {
  service: 'pro' | 'partage';
  pickupPointIds: string[];
  days: string[];
  departureTime: string;
  seats: number;
  pricePerSeat: number;
}) {
  if (!supabase) throw new Error('supabase_configuration');
  const { error } = await supabase.rpc('save_driver_service_preferences', {
    p_service: input.service,
    p_pickup_point_ids: input.pickupPointIds,
    p_days: input.days,
    p_departure_time: input.departureTime,
    p_seats: input.seats,
    p_price_per_seat: input.pricePerSeat,
  });
  if (error) throw error;
}

export function useDriverDocuments() {
  const { user, fakeSession } = useSession();
  return useQuery({ queryKey: ['driver-documents', user?.id ?? fakeSession?.profile.id], enabled: Boolean(fakeSession || (supabase && user)), queryFn: async ({ signal }) => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return getSimulatedDriverDocuments(fakeSession.profile.id);
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('documents').select('*').eq('driver_id', user.id).order('created_at', { ascending: false }).abortSignal(signal);
    if (error) throw error;
    return data ?? [];
  } });
}

export class DriverVerificationSubmissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriverVerificationSubmissionError';
  }
}

export async function submitDriverVerification(driverId: string): Promise<void> {
  // DEV-BYPASS: remove before launch
  const fakeSession = getDevBypassSession();
  if (fakeSession?.profile.id === driverId) {
    updateDevDriverProfile({ verification_status: 'en_verification' });
    const updatedDocuments = getSimulatedDriverDocuments(driverId).map((document) => ({
      ...document,
      status: 'en_verification' as const,
      updated_at: new Date().toISOString(),
    }));
    setSimulatedDriverDocuments(driverId, updatedDocuments);
    return;
  }
  if (!supabase) throw new Error('supabase_configuration');
  const { error } = await supabase.rpc('submit_verification');
  if (error) {
    const knownMessages = new Set([
      'Connexion requise.',
      'Votre compte conducteur n’est pas activé.',
      'Profil conducteur introuvable.',
      'Votre compte est déjà vérifié.',
    ]);
    if (error.message.startsWith('Éléments à compléter :') || knownMessages.has(error.message)) {
      throw new DriverVerificationSubmissionError(error.message);
    }
    throw error;
  }
}

export function useDriverTrips(past = false) {
  const { user, fakeSession } = useSession(); const client = useQueryClient(); const [offline, setOffline] = useState(false);
  const query = useQuery({ queryKey: ['driver-trips', user?.id ?? fakeSession?.profile.id, past], enabled: Boolean(fakeSession || (supabase && user)), queryFn: async ({ signal }): Promise<DriverTripItem[]> => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return getDemoDriverTrips().filter((trip) => past ? trip.status === 'termine' : trip.status !== 'termine');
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
    // DEV-BYPASS: remove before launch
    if (fakeSession) return;
    if (!supabase || !user) return;
    let channel = supabase.channel(createRealtimeTopic(`driver-trips-${past ? 'past' : 'future'}-${user.id}`))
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
  }, [client, user, fakeSession, past, tripIds]);
  return { ...query, offline };
}

export function useDriverTripPassengers(tripId: string | undefined) {
  // DEV-BYPASS: remove before launch
  const { fakeSession } = useSession();
  return useQuery({ queryKey: ['driver-passengers', tripId], enabled: Boolean(tripId && (fakeSession || supabase)), queryFn: async ({ signal }): Promise<DriverTripPassenger[]> => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return tripId === DEMO_DRIVER_TRIPS[0].id ? getDemoTripPassengers() : [];
    if (!supabase || !tripId) throw new Error('trip_required');
    const { data, error } = await supabase.rpc('get_driver_trip_passengers', { p_trip_id: tripId }).abortSignal(signal);
    if (error) throw error; return data ?? [];
  } });
}

export function useDriverRequestFeed(coordinate: { latitude: number; longitude: number } | null, enabled: boolean) {
  const { user, fakeSession } = useSession();
  const latitudeBucket = coordinate ? Math.round(coordinate.latitude * 100) / 100 : null;
  const longitudeBucket = coordinate ? Math.round(coordinate.longitude * 100) / 100 : null;
  const query = useQuery({ queryKey: ['driver-requests', user?.id ?? fakeSession?.profile.id, latitudeBucket, longitudeBucket], enabled: Boolean((fakeSession || (supabase && user)) && enabled), staleTime: 30_000, refetchInterval: enabled && !fakeSession ? 30_000 : false, queryFn: async ({ signal }): Promise<DriverRequestFeedItem[]> => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return getDemoDriverRequests();
    if (!supabase || !coordinate) throw new Error('location_required');
    const { data, error } = await supabase.rpc('driver_requests_feed', { p_driver_lat: coordinate.latitude, p_driver_lng: coordinate.longitude, p_radius_meters: 100000 }).abortSignal(signal);
    if (error) throw error; return data ?? [];
  } });
  return query;
}

export async function publishDriverTrip(input: { service: ServiceType; originPointId: string; destinationCity: string; departAt: string; seats: number; price: number }) {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) return addDemoDriverTrip(input);
  if (!supabase) throw new Error('supabase_configuration');
  const { data, error } = await supabase.rpc('driver_publish_trip', { p_service: input.service, p_origin_point_id: input.originPointId, p_destination_city: input.destinationCity, p_depart_at: input.departAt, p_seats_offered: input.seats, p_price: input.price });
  if (error) throw error; return data;
}

export async function driverAction(action: 'accept_request' | 'decline_request' | 'driver_arrived' | 'validate_boarding' | 'start_trip' | 'complete_trip' | 'cancel_trip', args: { p_request_id?: string; p_trip_id?: string; p_code?: string }) {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) {
    const tripId = args.p_trip_id ?? DEMO_DRIVER_TRIPS[0].id;
    if (action === 'accept_request') {
      const request = getDemoDriverRequests().find((item) => item.request_id === args.p_request_id);
      if (request) {
        const trip = getDemoDriverTrips().find((item) => item.id === tripId);
        if (trip) updateDemoDriverTrip(tripId, {
          status: 'confirme',
          seats_taken: trip.seats_taken + request.seats,
          passenger_count: trip.passenger_count + 1,
        });
        const passengers = getDemoTripPassengers();
        if (!passengers.some((item) => item.request_id === request.request_id)) {
          useDevBypassStore.getState().setTripPassengers([...passengers, {
            request_id: request.request_id,
            passenger_first_name: request.passenger_first_name,
            seats: request.seats,
            request_status: 'confirmee',
            paid: true,
            boarded: false,
            phone: '+237612345678',
          }]);
        }
        useDevBypassStore.getState().setDriverRequests(
          getDemoDriverRequests().filter((item) => item.request_id !== request.request_id),
        );
        updateDemoRequestStatus('confirmee');
        return { ...request, trip_id: tripId };
      }
      return null;
    }
    if (action === 'decline_request') {
      useDevBypassStore.getState().setDriverRequests(
        getDemoDriverRequests().filter((item) => item.request_id !== args.p_request_id),
      );
      return null;
    }
    if (action === 'validate_boarding') {
      const passengers = getDemoTripPassengers().map((passenger) => ({
        ...passenger,
        boarded: passenger.paid || passenger.boarded,
      }));
      useDevBypassStore.getState().setTripPassengers(passengers);
      updateDemoRequestStatus('en_cours');
      return passengers.filter(({ boarded }) => boarded).map(({ passenger_first_name, seats }) => ({ passenger_first_name, seats }));
    }
    if (action === 'driver_arrived') {
      updateDemoDriverTrip(tripId, { driver_arrived_at: new Date().toISOString() });
      return null;
    }
    if (action === 'start_trip') return updateDemoDriverTrip(tripId, { status: 'en_cours' });
    if (action === 'complete_trip') return updateDemoDriverTrip(tripId, { status: 'termine' });
    return updateDemoDriverTrip(tripId, { status: 'annule' });
  }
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
