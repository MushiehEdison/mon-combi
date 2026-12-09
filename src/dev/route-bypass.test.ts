import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchDevBypassRoute } from './route-bypass';

const mocks = vi.hoisted(() => ({
  isActive: vi.fn(),
  fetchProvider: vi.fn(),
}));

vi.mock('./auth-bypass', () => ({ isDevBypassActive: mocks.isActive }));
vi.mock('@/services/openrouteservice-provider', () => ({
  fetchOpenRouteServiceRoute: mocks.fetchProvider,
  OpenRouteServiceError: class MockOpenRouteServiceError extends Error {},
}));

const originalKey = process.env.EXPO_PUBLIC_DEV_ORS_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.EXPO_PUBLIC_DEV_ORS_KEY;
  else process.env.EXPO_PUBLIC_DEV_ORS_KEY = originalKey;
  mocks.isActive.mockReset();
  mocks.fetchProvider.mockReset();
});

describe('dev-bypass route adapter', () => {
  it('refuses direct routing when there is no active fake session', async () => {
    process.env.EXPO_PUBLIC_DEV_ORS_KEY = 'test-only-fixture-key';
    mocks.isActive.mockReturnValue(false);

    await expect(fetchDevBypassRoute([], 'driving')).rejects.toMatchObject({
      reason: 'no_real_session',
    });
    expect(mocks.fetchProvider).not.toHaveBeenCalled();
  });

  it('refuses direct routing when its development-only provider key is absent', async () => {
    delete process.env.EXPO_PUBLIC_DEV_ORS_KEY;
    mocks.isActive.mockReturnValue(true);

    await expect(fetchDevBypassRoute([], 'driving')).rejects.toMatchObject({
      reason: 'no_key',
    });
    expect(mocks.fetchProvider).not.toHaveBeenCalled();
  });

  it('uses the shared provider only for an active fake session with the dev key', async () => {
    const points = [{ latitude: 4.049, longitude: 9.694 }, { latitude: 3.866, longitude: 11.518 }];
    const route = { coordinates: [[9.694, 4.049], [11.518, 3.866]], distanceMeters: 250_000, durationSeconds: 10_000, steps: [], alternatives: [] };
    process.env.EXPO_PUBLIC_DEV_ORS_KEY = 'test-only-fixture-key';
    mocks.isActive.mockReturnValue(true);
    mocks.fetchProvider.mockResolvedValue(route);

    await expect(fetchDevBypassRoute(points, 'driving')).resolves.toEqual(route);
    expect(mocks.fetchProvider).toHaveBeenCalledWith(points, 'driving', 'test-only-fixture-key', undefined);
  });
});
