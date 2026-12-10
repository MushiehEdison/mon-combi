type NavigationProfile = {
  is_driver: boolean;
  is_passenger: boolean;
};

type DriverProfile = {
  services: readonly string[];
};

type NavigationDecisionInput = {
  authenticated: boolean;
  sessionExpired: boolean;
  profileLoaded: boolean;
  profile: NavigationProfile | null;
  roleHydrated: boolean;
  activeRole: 'driver' | 'passenger' | null;
  driverProfileLoaded: boolean;
  driverProfile: DriverProfile | null;
  currentSegments: readonly string[];
};

const SHARED_ROUTES = new Set([
  'search',
  'request',
  'request-report',
  'notifications',
  'payment',
  'settings',
]);

const DRIVER_SETUP_ROUTES = new Set(['services', 'vehicle', 'documents', 'verification']);
const INTRO_ROUTES = new Set(['role', '(intro)', 'splash', 'intro-1', 'intro-2']);

export function getNavigationTarget({
  authenticated,
  sessionExpired,
  profileLoaded,
  profile,
  roleHydrated,
  activeRole,
  driverProfileLoaded,
  driverProfile,
  currentSegments,
}: NavigationDecisionInput): string | null {
  if (!profileLoaded || !roleHydrated) return null;

  const [group, screen] = currentSegments;
  if (group === 'legal' || SHARED_ROUTES.has(group ?? '')) return null;

  if (!authenticated) {
    const target = sessionExpired
      ? '/auth/login'
      : group && (group === 'auth' || INTRO_ROUTES.has(group))
        ? null
        : '/splash';
    return target === currentSegmentsToPath(currentSegments) ? null : target;
  }

  if (!profile) return null;

  const role = activeRole === 'driver' && profile.is_driver
    ? 'driver'
    : activeRole === 'passenger' && profile.is_passenger
      ? 'passenger'
      : profile.is_passenger
        ? 'passenger'
        : profile.is_driver
          ? 'driver'
          : null;

  if (!role) {
    const target = group === 'role' ? null : '/role';
    return target === currentSegmentsToPath(currentSegments) ? null : target;
  }

  if (role === 'driver' && !driverProfileLoaded) return null;

  if (role === 'driver' && driverProfile?.services.length === 0) {
    const onDriverSetupRoute = group === 'driver' && DRIVER_SETUP_ROUTES.has(screen ?? '');
    if (!onDriverSetupRoute) return '/driver/services';
  }

  const target = group === role ? null : `/${role}`;
  return target === currentSegmentsToPath(currentSegments) ? null : target;
}

function currentSegmentsToPath(segments: readonly string[]): string | null {
  return segments.length ? `/${segments.join('/')}` : null;
}
