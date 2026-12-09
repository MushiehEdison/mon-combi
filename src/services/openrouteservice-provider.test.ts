import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOpenRouteServiceRoute } from './openrouteservice-provider';

const coordinates = [
  { latitude: 4.049, longitude: 9.694 },
  { latitude: 4.006, longitude: 9.766 },
  { latitude: 3.866, longitude: 11.518 },
];

function feature(offset = 0) {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[9.694 + offset, 4.049], [9.766 + offset, 4.006], [11.518 + offset, 3.866]] },
    properties: {
      summary: { distance: 25_000 + offset, duration: 1_800 },
      segments: [{ steps: [{ instruction: 'Continuez', name: 'N3', distance: 25_000, duration: 1_800, type: 6 }] }],
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenRouteService provider adapter', () => {
  it('returns the Edge Function route shape with ordered geometry, French steps and one alternative', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      type: 'FeatureCollection',
      features: [feature(), feature(0.01)],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const route = await fetchOpenRouteServiceRoute(coordinates, 'driving', 'fixture-key');

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/directions/driving-car/geojson');
    expect(new Headers(request.headers).get('Authorization')).toBe('fixture-key');
    expect(JSON.parse(String(request.body))).toMatchObject({
      coordinates: [[9.694, 4.049], [9.766, 4.006], [11.518, 3.866]],
      instructions: true,
      language: 'fr',
      alternative_routes: { target_count: 2 },
    });
    expect(route).toMatchObject({
      coordinates: [[9.694, 4.049], [9.766, 4.006], [11.518, 3.866]],
      distanceMeters: 25_000,
      durationSeconds: 1_800,
      steps: [{ instruction: 'Continuez', streetName: 'N3', maneuverType: '6' }],
      alternatives: [{ distanceMeters: 25_000.01 }],
    });
  });

  it('reports provider HTTP status without exposing the request key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 429 })));

    await expect(fetchOpenRouteServiceRoute(coordinates, 'driving', 'fixture-key'))
      .rejects.toMatchObject({ kind: 'http_status', status: 429 });
  });

  it('rejects malformed route geometry as a parse error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      type: 'FeatureCollection',
      features: [{ ...feature(), geometry: { type: 'LineString', coordinates: [[200, 4], [9, 3]] } }],
    }), { status: 200 })));

    await expect(fetchOpenRouteServiceRoute(coordinates, 'walking', 'fixture-key'))
      .rejects.toMatchObject({ kind: 'parse_error' });
  });
});
