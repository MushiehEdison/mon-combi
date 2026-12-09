import { describe, expect, it } from 'vitest';
import type { DriverRequestFeedItem } from '@/types/database';
import { getWaitingCounts, groupNearbyDemand, isActiveDriverTrip } from './demand';

const request = (overrides: Partial<DriverRequestFeedItem>): DriverRequestFeedItem => ({
  request_id: 'request',
  passenger_first_name: 'Amina',
  point_id: 'akwa',
  point_name: 'Akwa',
  city: 'Douala',
  latitude: 4.049,
  longitude: 9.694,
  destination_city: 'Yaoundé',
  seats: 1,
  depart_at: '2026-01-01T10:00:00.000Z',
  distance_meters: 1000,
  trip_id: null,
  price_per_seat: 5000,
  ...overrides,
});

describe('driver pickup-point demand', () => {
  it('treats confirmed and in-progress trips as active, but not open or completed trips', () => {
    expect(isActiveDriverTrip({ status: 'confirme' })).toBe(true);
    expect(isActiveDriverTrip({ status: 'en_cours' })).toBe(true);
    expect(isActiveDriverTrip({ status: 'ouvert' })).toBe(false);
    expect(isActiveDriverTrip({ status: 'termine' })).toBe(false);
  });

  it('groups unassigned requests by point and sums the passenger seats', () => {
    const requests = [
      request({ request_id: 'near-1', seats: 2 }),
      request({ request_id: 'near-2', seats: 1, distance_meters: 800 }),
      request({ request_id: 'far', point_id: 'yassa', point_name: 'Yassa', distance_meters: 4000 }),
      request({ request_id: 'assigned', trip_id: 'trip-1', seats: 4 }),
    ];

    const groups = groupNearbyDemand(requests, [{
      id: 'akwa',
      name: 'Akwa',
      city: 'Douala',
      coordinate: { latitude: 4.049, longitude: 9.694 },
    }]);

    expect(groups.map(({ id, passengerCount, requests: grouped }) => [id, passengerCount, grouped.length])).toEqual([
      ['akwa', 3, 2],
      ['yassa', 1, 1],
    ]);
    expect(groups[0].distanceMeters).toBe(800);
  });

  it('counts everyone waiting at a point, including requests already linked to a departure', () => {
    const counts = getWaitingCounts([
      request({ seats: 2 }),
      request({ request_id: 'assigned', seats: 3, trip_id: 'trip-1' }),
    ]);

    expect(counts.get('akwa')).toBe(5);
  });
});
