import { describe, expect, it } from 'vitest';
import { getNavigationTarget } from './navigation-decision';

const base = {
  authenticated: true,
  sessionExpired: false,
  profileLoaded: true,
  profile: { is_driver: false, is_passenger: true },
  roleHydrated: true,
  activeRole: 'passenger' as const,
  driverProfileLoaded: true,
  driverProfile: null,
  currentSegments: ['auth', 'login'],
};

describe('getNavigationTarget', () => {
  it('waits for auth, profile, role, and driver-profile hydration', () => {
    expect(getNavigationTarget({ ...base, profileLoaded: false })).toBeNull();
    expect(getNavigationTarget({ ...base, roleHydrated: false })).toBeNull();
    expect(getNavigationTarget({
      ...base,
      activeRole: 'driver',
      profile: { is_driver: true, is_passenger: false },
      driverProfileLoaded: false,
    })).toBeNull();
  });

  it('routes passengers home and does not redirect an already-correct passenger route', () => {
    expect(getNavigationTarget(base)).toBe('/passenger');
    expect(getNavigationTarget({ ...base, currentSegments: ['passenger'] })).toBeNull();
  });

  it('routes drivers with services home and leaves their home route alone', () => {
    const driver = {
      ...base,
      activeRole: 'driver' as const,
      profile: { is_driver: true, is_passenger: false },
      driverProfile: { services: ['pro'] },
    };
    expect(getNavigationTarget(driver)).toBe('/driver');
    expect(getNavigationTarget({ ...driver, currentSegments: ['driver'] })).toBeNull();
  });

  it('sends drivers without services to setup once and preserves setup routes', () => {
    const driver = {
      ...base,
      activeRole: 'driver' as const,
      profile: { is_driver: true, is_passenger: false },
      driverProfile: { services: [] },
    };
    expect(getNavigationTarget(driver)).toBe('/driver/services');
    for (const screen of ['services', 'vehicle', 'documents', 'verification']) {
      expect(getNavigationTarget({ ...driver, currentSegments: ['driver', screen] })).toBeNull();
    }
  });

  it('does not assume an empty service list when the driver profile is missing', () => {
    expect(getNavigationTarget({
      ...base,
      activeRole: 'driver',
      profile: { is_driver: true, is_passenger: false },
      driverProfile: null,
    })).toBe('/driver');
  });

  it('keeps authenticated users on shared routes', () => {
    expect(getNavigationTarget({ ...base, currentSegments: ['settings', 'language'] })).toBeNull();
  });

  it('routes unauthenticated users to login after session expiry', () => {
    expect(getNavigationTarget({
      ...base,
      authenticated: false,
      profile: null,
      sessionExpired: true,
      currentSegments: ['passenger'],
    })).toBe('/auth/login');
    expect(getNavigationTarget({
      ...base,
      authenticated: false,
      profile: null,
      sessionExpired: true,
      currentSegments: ['auth', 'login'],
    })).toBeNull();
  });
});
