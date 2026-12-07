import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { MapCoordinate } from './types';

export type LocationState = 'requesting' | 'granted' | 'denied' | 'unavailable';

export function useUserLocation(enabled = true) {
  const [coordinate, setCoordinate] = useState<MapCoordinate | null>(null);
  const [state, setState] = useState<LocationState>('requesting');

  const requestLocation = useCallback(async (force = false): Promise<MapCoordinate | null> => {
    if (coordinate) return coordinate;
    if (!enabled && !force) return null;
    setState('requesting');
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setCoordinate(null);
        setState('denied');
        return null;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCoordinate({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setState('granted');
      return { latitude: position.coords.latitude, longitude: position.coords.longitude };
    } catch {
      setCoordinate(null);
      setState('unavailable');
      return null;
    }
  }, [coordinate, enabled]);

  useEffect(() => { const timer = setTimeout(() => { void requestLocation(); }, 0); return () => clearTimeout(timer); }, [requestLocation]);
  return { coordinate, state, requestLocation };
}
