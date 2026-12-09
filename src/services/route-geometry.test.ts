import { describe, expect, it } from 'vitest';
import { distanceAlongRouteMeters, distanceToRouteMeters, decodeRouteGeometry, getNextRouteStep, getRouteDisplayState, isValidRouteCoordinates, routeCacheKey } from './route-geometry';
import type { RouteResult } from './getRoute';

describe('route geometry helpers', () => {
  it('validates ordered route coordinates and enforces the stop limit', () => {
    expect(isValidRouteCoordinates([
      { latitude: 4.05, longitude: 9.7 },
      { latitude: 3.86, longitude: 11.5 },
    ])).toBe(true);
    expect(isValidRouteCoordinates([{ latitude: 91, longitude: 9 }, { latitude: 4, longitude: 10 }])).toBe(false);
    expect(isValidRouteCoordinates(Array.from({ length: 11 }, () => ({ latitude: 4, longitude: 10 })))).toBe(false);
  });

  it('decodes GeoJSON in longitude-latitude order', () => {
    expect(decodeRouteGeometry({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[9.694, 4.049], [11.518, 3.866]] } })).toEqual([
      { longitude: 9.694, latitude: 4.049 },
      { longitude: 11.518, latitude: 3.866 },
    ]);
  });

  it('decodes encoded geometry using the supplied polyline precision', () => {
    const encoded = encodePolyline([{ latitude: 4.05, longitude: 9.7 }, { latitude: 3.86, longitude: 11.5 }], 6);
    expect(decodeRouteGeometry(encoded, 6)).toEqual([
      { latitude: 4.05, longitude: 9.7 },
      { latitude: 3.86, longitude: 11.5 },
    ]);
  });

  it('measures distance from the route in meters', () => {
    const route = [{ latitude: 4, longitude: 9.7 }, { latitude: 4, longitude: 9.71 }];
    expect(distanceToRouteMeters({ latitude: 4.0009, longitude: 9.705 }, route)).toBeGreaterThan(90);
    expect(distanceToRouteMeters({ latitude: 4.0009, longitude: 9.705 }, route)).toBeLessThan(110);
  });

  it('selects the next maneuver from the driver position along the route', () => {
    const route = [{ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0.01 }];
    const progress = distanceAlongRouteMeters({ latitude: 0, longitude: 0.005 }, route);
    const next = getNextRouteStep([
      { instruction: 'Continuez', streetName: '', distanceMeters: 400, durationSeconds: 30, maneuverType: 'continue' },
      { instruction: 'Tournez', streetName: 'Rue centrale', distanceMeters: 700, durationSeconds: 60, maneuverType: 'turn' },
    ], progress);
    expect(next?.step.instruction).toBe('Tournez');
    expect(next?.remainingMeters).toBeGreaterThan(540);
    expect(next?.remainingMeters).toBeLessThan(560);
  });

  it('keys cache entries from rounded ordered coordinates and mode', () => {
    const first = routeCacheKey([{ latitude: 4.05101, longitude: 9.76702 }, { latitude: 3.86601, longitude: 11.51802 }], 'driving');
    const rounded = routeCacheKey([{ latitude: 4.05103, longitude: 9.76704 }, { latitude: 3.86603, longitude: 11.51804 }], 'driving');
    expect(first).toBe(rounded);
    expect(routeCacheKey([{ latitude: 4.05101, longitude: 9.76702 }, { latitude: 3.86601, longitude: 11.51802 }], 'walking')).not.toBe(first);
  });

  it('marks approximate fallback routes for a visible label and retry', () => {
    const fallback = {
      coordinates: [{ latitude: 4, longitude: 9 }, { latitude: 3, longitude: 10 }],
      distanceMeters: 1,
      durationSeconds: 1,
      steps: [],
      alternatives: [],
      approximate: true,
    } satisfies RouteResult;
    expect(getRouteDisplayState(fallback.approximate)).toEqual({
      approximate: true,
      fallbackLabelKey: 'routing.straightDistanceLabel',
      retryAvailable: true,
    });
    expect(getRouteDisplayState(false).fallbackLabelKey).toBeNull();
  });
});

function encodePolyline(coordinates: readonly { latitude: number; longitude: number }[], precision: number): string {
  let previousLatitude = 0;
  let previousLongitude = 0;
  let result = '';
  const factor = 10 ** precision;
  const encodeValue = (value: number) => {
    let encoded = value < 0 ? ~(value << 1) : value << 1;
    let output = '';
    while (encoded >= 0x20) {
      output += String.fromCharCode((0x20 | (encoded & 0x1f)) + 63);
      encoded >>= 5;
    }
    return output + String.fromCharCode(encoded + 63);
  };
  for (const coordinate of coordinates) {
    const latitude = Math.round(coordinate.latitude * factor);
    const longitude = Math.round(coordinate.longitude * factor);
    result += encodeValue(latitude - previousLatitude) + encodeValue(longitude - previousLongitude);
    previousLatitude = latitude;
    previousLongitude = longitude;
  }
  return result;
}
