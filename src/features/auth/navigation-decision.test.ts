import { describe, expect, it } from 'vitest';
import {
  DRIVER_ALLOWED_ROUTES,
  getNavigationDecision,
  stripBasePath,
  type NavigationDecisionInput,
} from './navigation-decision';

const base: NavigationDecisionInput = {
  pathname: '/passenger',
  basePath: '',
  authenticated: true,
  sessionExpired: false,
  role: 'passenger',
  isAdmin: false,
  isDevelopment: false,
  loading: {
    session: false,
    profile: false,
    role: false,
    verification: false,
  },
  verificationStatus: null,
  onboardingFlags: {},
};

describe('getNavigationDecision', () => {
  it('does not redirect while session, profile, role, or verification is loading', () => {
    for (const loadingPart of Object.keys(base.loading) as (keyof NavigationDecisionInput['loading'])[]) {
      expect(getNavigationDecision({
        ...base,
        pathname: '/driver/documents',
        role: 'driver',
        loading: { ...base.loading, [loadingPart]: true },
      })).toEqual({ kind: 'loading' });
    }
  });

  it('allows every driver management route before verification and onboarding are complete', () => {
    for (const pathname of DRIVER_ALLOWED_ROUTES) {
      expect(getNavigationDecision({
        ...base,
        pathname,
        role: 'driver',
        verificationStatus: 'non_soumis',
        onboardingFlags: { profile: false, vehicle: false, documents: false, services: false },
      })).toEqual({ kind: 'allow' });
    }
  });

  it('strips the GitHub Pages base path before applying the driver route policy', () => {
    expect(stripBasePath('/mon-combi/driver/documents', '/mon-combi')).toBe('/driver/documents');
    expect(stripBasePath('/mon-combi/driver/documents')).toBe('/driver/documents');
    expect(getNavigationDecision({
      ...base,
      pathname: '/mon-combi/driver/documents',
      basePath: '/mon-combi',
      role: 'driver',
    })).toEqual({ kind: 'allow' });
  });

  it('redirects passengers away from driver routes to their own home', () => {
    for (const pathname of DRIVER_ALLOWED_ROUTES) {
      expect(getNavigationDecision({ ...base, pathname })).toEqual({
        kind: 'redirect',
        target: '/passenger',
      });
    }
  });

  it('allows an authenticated passenger on passenger routes', () => {
    expect(getNavigationDecision(base)).toEqual({ kind: 'allow' });
  });

  it('allows unverified drivers to open shared settings and notification routes', () => {
    for (const pathname of ['/settings', '/settings/notifications', '/notifications']) {
      expect(getNavigationDecision({
        ...base,
        pathname,
        role: 'driver',
        verificationStatus: 'en_verification',
      })).toEqual({ kind: 'allow' });
    }
  });

  it('sends an authenticated user without a selected role to role selection', () => {
    expect(getNavigationDecision({ ...base, pathname: '/driver', role: null })).toEqual({
      kind: 'redirect',
      target: '/role',
    });
  });
});
