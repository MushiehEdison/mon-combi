import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { supabase } from '@/services/supabase';

const TASK = 'mon-combi-driver-live-location';
const ACTIVE_TRIP_KEY = 'mon-combi.active-tracking-trip';
let foregroundSubscription: Location.LocationSubscription | null = null;

if (Platform.OS !== 'web') {
  TaskManager.defineTask(TASK, async ({ data, error }) => {
    const tripId = await AsyncStorage.getItem(ACTIVE_TRIP_KEY);
    if (error) {
      await stopDriverTracking(tripId ?? undefined);
      return;
    }
    if (!supabase) return;
    const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
    const latest = locations?.at(-1);
    if (!tripId || !latest) return;
    const { error: publishError } = await supabase.rpc('publish_driver_location', { p_trip_id: tripId, p_latitude: latest.coords.latitude, p_longitude: latest.coords.longitude });
    if (publishError && /trajet est terminé|indisponible|en ligne/i.test(publishError.message)) await stopDriverTracking(tripId);
  });
}

async function publish(tripId: string, position: Location.LocationObject) {
  if (!supabase) return;
  const { error } = await supabase.rpc('publish_driver_location', { p_trip_id: tripId, p_latitude: position.coords.latitude, p_longitude: position.coords.longitude });
  if (error && /trajet est terminé|indisponible|en ligne/i.test(error.message)) await stopDriverTracking(tripId);
}

export async function startDriverTracking(tripId: string) {
  if (!supabase) throw new Error('supabase_configuration');
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) throw new Error('location_permission_denied');
  let backgroundGranted = false;
  if (Platform.OS === 'android') {
    const background = await Location.requestBackgroundPermissionsAsync();
    backgroundGranted = background.granted;
  }
  const { error } = await supabase.rpc('start_driver_tracking', { p_trip_id: tripId });
  if (error) throw error;
  await AsyncStorage.setItem(ACTIVE_TRIP_KEY, tripId);
  await stopWatchOnly();
  try {
    if (Platform.OS === 'android' && backgroundGranted) {
      const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(TASK);
      if (!alreadyRunning) {
        await Location.startLocationUpdatesAsync(TASK, {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 7000,
          distanceInterval: 0,
          foregroundService: {
            notificationTitle: 'Trajet en cours',
            notificationBody: 'Votre position est partagée avec les passagers de ce trajet.',
            killServiceOnDestroy: false,
          },
        });
      }
    } else {
      foregroundSubscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 7000, distanceInterval: 0 },
        position => { void publish(tripId, position); },
      );
    }
  } catch (trackingError) {
    await stopDriverTracking(tripId);
    throw trackingError;
  }
}
async function stopWatchOnly() { foregroundSubscription?.remove(); foregroundSubscription = null; }
export async function stopDriverTracking(tripId?: string) {
  const current = await AsyncStorage.getItem(ACTIVE_TRIP_KEY);
  if (tripId && current && tripId !== current) return;
  await stopWatchOnly();
  if (Platform.OS !== 'web') {
    const running = await Location.hasStartedLocationUpdatesAsync(TASK);
    if (running) await Location.stopLocationUpdatesAsync(TASK);
  }
  await AsyncStorage.removeItem(ACTIVE_TRIP_KEY);
}
export async function stopTrackingForSignOut() { await stopDriverTracking(); }
