import { CombiPoint, MapCoordinate } from './types';

/** TODO: Coordinates are approximate placeholders; replace them with Mon Combi's verified client locations. */
export const COMBI_POINTS: readonly CombiPoint[] = [
  { id: 'douala-yassa', name: 'Yassa', city: 'Douala', coordinate: { latitude: 4.006, longitude: 9.766 } },
  { id: 'douala-total-logbaba', name: 'Total Logbaba', city: 'Douala', coordinate: { latitude: 4.038, longitude: 9.758 } },
  { id: 'douala-carrefour-agip', name: 'Carrefour Agip', city: 'Douala', coordinate: { latitude: 4.050, longitude: 9.721 } },
  { id: 'douala-akwa', name: 'Akwa', city: 'Douala', coordinate: { latitude: 4.049, longitude: 9.694 } },
  { id: 'douala-bonamoussadi', name: 'Bonamoussadi', city: 'Douala', coordinate: { latitude: 4.089, longitude: 9.735 } },
  { id: 'yaounde-poste-centrale', name: 'Poste Centrale', city: 'Yaoundé', coordinate: { latitude: 3.866, longitude: 11.518 } },
  { id: 'yaounde-rond-point-nlongkak', name: 'Rond-point Nlongkak', city: 'Yaoundé', coordinate: { latitude: 3.884, longitude: 11.516 } },
  { id: 'yaounde-mvan', name: 'Mvan', city: 'Yaoundé', coordinate: { latitude: 3.832, longitude: 11.520 } },
  { id: 'yaounde-nkolbisson', name: 'Nkolbisson', city: 'Yaoundé', coordinate: { latitude: 3.866, longitude: 11.505 } },
];

export const DOUALA_CENTER: MapCoordinate = { latitude: 4.051, longitude: 9.767 };

export function distanceInKilometers(from: MapCoordinate, to: MapCoordinate) {
  const earthRadiusKm = 6371;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const value = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}
