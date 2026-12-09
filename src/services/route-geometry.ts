import type { MapCoordinate } from '@/features/map/types';

export type RouteStep = {
  instruction: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
};

export type RouteOption = {
  coordinates: MapCoordinate[];
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStep[];
};

export function getRouteDisplayState(approximate = false): { approximate: boolean; fallbackLabelKey: string | null; retryAvailable: boolean } {
  return { approximate, fallbackLabelKey: approximate ? 'routing.straightDistanceLabel' : null, retryAvailable: approximate };
}

export function isValidRouteCoordinates(coordinates: readonly MapCoordinate[]): boolean {
  return coordinates.length >= 2 && coordinates.length <= 10 && coordinates.every(({ latitude, longitude }) =>
    Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180);
}

export function decodeRouteGeometry(value: unknown, precision = 5): MapCoordinate[] | null {
  if (typeof value === 'string') return decodePolyline(value, precision);
  let rawCoordinates = value;
  if (typeof value === 'object' && value !== null) {
    if ('geometry' in value && typeof value.geometry === 'object' && value.geometry !== null && 'coordinates' in value.geometry) {
      rawCoordinates = value.geometry.coordinates;
    } else if ('coordinates' in value) {
      rawCoordinates = value.coordinates;
    }
  }
  if (!Array.isArray(rawCoordinates)) return null;
  const coordinates: MapCoordinate[] = [];
  for (const point of rawCoordinates) {
    if (!Array.isArray(point) || point.length < 2 || typeof point[0] !== 'number' || typeof point[1] !== 'number') return null;
    const [longitude, latitude] = point;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) return null;
    coordinates.push({ longitude, latitude });
  }
  return coordinates.length >= 2 ? coordinates : null;
}

function decodePolyline(encoded: string, precision: number): MapCoordinate[] | null {
  if (!Number.isInteger(precision) || precision < 0 || precision > 7) return null;
  const factor = 10 ** precision;
  const result: MapCoordinate[] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  try {
    while (index < encoded.length) {
      let shift = 0;
      let value = 0;
      let chunk: number;
      do {
        chunk = encoded.charCodeAt(index++) - 63;
        if (chunk < 0 || chunk > 63 || shift > 30) return null;
        value |= (chunk & 0x1f) << shift;
        shift += 5;
      } while (chunk >= 0x20 && index < encoded.length);
      if (chunk >= 0x20) return null;
      latitude += value & 1 ? ~(value >> 1) : value >> 1;

      shift = 0;
      value = 0;
      do {
        chunk = encoded.charCodeAt(index++) - 63;
        if (chunk < 0 || chunk > 63 || shift > 30) return null;
        value |= (chunk & 0x1f) << shift;
        shift += 5;
      } while (chunk >= 0x20 && index < encoded.length);
      if (chunk >= 0x20) return null;
      longitude += value & 1 ? ~(value >> 1) : value >> 1;

      const coordinate = { latitude: latitude / factor, longitude: longitude / factor };
      if (coordinate.latitude < -90 || coordinate.latitude > 90 || coordinate.longitude < -180 || coordinate.longitude > 180) return null;
      result.push(coordinate);
    }
  } catch {
    return null;
  }
  return result.length >= 2 ? result : null;
}

export function routeCacheKey(coordinates: readonly MapCoordinate[], mode: string): string {
  const round = (value: number) => value.toFixed(4);
  return `${mode}:${coordinates.map(({ latitude, longitude }) => `${round(latitude)},${round(longitude)}`).join(';')}`;
}

export function distanceToRouteMeters(point: MapCoordinate, route: readonly MapCoordinate[]): number {
  if (!route.length) return Number.POSITIVE_INFINITY;
  if (route.length === 1) return distanceMeters(point, route[0]);
  const latitudeScale = 111_320;
  const longitudeScale = latitudeScale * Math.cos(point.latitude * Math.PI / 180);
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1];
    const end = route[index];
    const ax = (start.longitude - point.longitude) * longitudeScale;
    const ay = (start.latitude - point.latitude) * latitudeScale;
    const bx = (end.longitude - point.longitude) * longitudeScale;
    const by = (end.latitude - point.latitude) * latitudeScale;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared));
    nearest = Math.min(nearest, Math.hypot(ax + projection * dx, ay + projection * dy));
  }
  return nearest;
}

export function distanceAlongRouteMeters(point: MapCoordinate, route: readonly MapCoordinate[]): number {
  if (route.length < 2) return 0;
  const latitudeScale = 111_320;
  const longitudeScale = latitudeScale * Math.cos(point.latitude * Math.PI / 180);
  let distanceBeforeSegment = 0;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let progress = 0;
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1];
    const end = route[index];
    const ax = (start.longitude - point.longitude) * longitudeScale;
    const ay = (start.latitude - point.latitude) * latitudeScale;
    const bx = (end.longitude - point.longitude) * longitudeScale;
    const by = (end.latitude - point.latitude) * latitudeScale;
    const dx = bx - ax;
    const dy = by - ay;
    const segmentLength = Math.hypot(dx, dy);
    const lengthSquared = segmentLength ** 2;
    const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared));
    const distance = Math.hypot(ax + projection * dx, ay + projection * dy);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      progress = distanceBeforeSegment + segmentLength * projection;
    }
    distanceBeforeSegment += segmentLength;
  }
  return progress;
}

export function getNextRouteStep(steps: readonly RouteStep[], distanceAlongRoute: number): { step: RouteStep; remainingMeters: number } | null {
  let distanceAtStepEnd = 0;
  for (const step of steps) {
    distanceAtStepEnd += step.distanceMeters;
    if (step.distanceMeters > 0 && distanceAlongRoute < distanceAtStepEnd) {
      return { step, remainingMeters: Math.max(0, distanceAtStepEnd - distanceAlongRoute) };
    }
  }
  return null;
}

export function splitRouteAtCoordinate(route: readonly MapCoordinate[], point: MapCoordinate): { completed: MapCoordinate[]; remaining: MapCoordinate[] } {
  if (route.length < 2) return { completed: [], remaining: [...route] };
  const latitudeScale = 111_320;
  const longitudeScale = latitudeScale * Math.cos(point.latitude * Math.PI / 180);
  let nearestDistance = Number.POSITIVE_INFINITY;
  let nearestIndex = 0;
  let nearestPoint = route[0];
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1];
    const end = route[index];
    const ax = (start.longitude - point.longitude) * longitudeScale;
    const ay = (start.latitude - point.latitude) * latitudeScale;
    const bx = (end.longitude - point.longitude) * longitudeScale;
    const by = (end.latitude - point.latitude) * latitudeScale;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared));
    const distance = Math.hypot(ax + projection * dx, ay + projection * dy);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
      nearestPoint = {
        latitude: start.latitude + (end.latitude - start.latitude) * projection,
        longitude: start.longitude + (end.longitude - start.longitude) * projection,
      };
    }
  }
  return {
    completed: [...route.slice(0, nearestIndex), nearestPoint],
    remaining: [nearestPoint, ...route.slice(nearestIndex)],
  };
}

function distanceMeters(first: MapCoordinate, second: MapCoordinate): number {
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(first.latitude)) * Math.cos(toRadians(second.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}
