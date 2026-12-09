import type { DriverRequestFeedItem, DriverTripItem } from '@/types/database';
import type { MapCoordinate } from '@/features/map/types';

export type PickupPointSummary = {
  id: string;
  name: string;
  city: string;
  coordinate: MapCoordinate;
};

export type NearbyDemandGroup = PickupPointSummary & {
  passengerCount: number;
  distanceMeters: number;
  requests: DriverRequestFeedItem[];
};

export function isActiveDriverTrip(trip: Pick<DriverTripItem, 'status'>): boolean {
  return trip.status === 'confirme' || trip.status === 'en_cours';
}

export function getWaitingCounts(requests: readonly DriverRequestFeedItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const request of requests) {
    counts.set(request.point_id, (counts.get(request.point_id) ?? 0) + request.seats);
  }
  return counts;
}

export function groupNearbyDemand(
  requests: readonly DriverRequestFeedItem[],
  points: readonly PickupPointSummary[],
): NearbyDemandGroup[] {
  const pointById = new Map(points.map((point) => [point.id, point]));
  const groups = new Map<string, NearbyDemandGroup>();

  for (const request of requests) {
    if (request.trip_id) continue;
    const point = pointById.get(request.point_id);
    const existing = groups.get(request.point_id);
    if (existing) {
      existing.passengerCount += request.seats;
      existing.distanceMeters = Math.min(existing.distanceMeters, request.distance_meters);
      existing.requests.push(request);
      continue;
    }

    groups.set(request.point_id, {
      id: request.point_id,
      name: point?.name ?? request.point_name,
      city: point?.city ?? request.city,
      coordinate: point?.coordinate ?? { latitude: request.latitude, longitude: request.longitude },
      passengerCount: request.seats,
      distanceMeters: request.distance_meters,
      requests: [request],
    });
  }

  return [...groups.values()].sort((first, second) => first.distanceMeters - second.distanceMeters);
}
