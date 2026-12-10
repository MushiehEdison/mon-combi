export type AppRole = 'driver' | 'passenger';
export type VerificationStatus =
  | 'non_soumis'
  | 'en_verification'
  | 'valide'
  | 'refuse'
  | null;

export const DRIVER_ALLOWED_ROUTES = [
  '/driver',
  '/driver/documents',
  '/driver/history',
  '/driver/map',
  '/driver/payments',
  '/driver/profile',
  '/driver/services',
  '/driver/vehicle',
  '/driver/verification',
] as const;

const SHARED_ROUTES = [
  '/notifications',
  '/payment',
  '/request',
  '/request-report',
  '/search',
  '/settings',
] as const;

const PUBLIC_ROUTES = ['/auth', '/intro-1', '/intro-2', '/role', '/splash'] as const;
const driverRoutes = new Set<string>(DRIVER_ALLOWED_ROUTES);
const APP_ROUTE_ROOTS = new Set([
  'admin',
  'auth',
  'dev',
  'driver',
  'intro-1',
  'intro-2',
  'legal',
  'notifications',
  'passenger',
  'payment',
  'request',
  'request-report',
  'role',
  'search',
  'settings',
  'splash',
]);

export type NavigationDecision =
  | { kind: 'loading' }
  | { kind: 'allow' }
  | { kind: 'redirect'; target: string };

export type NavigationDecisionInput = {
  pathname: string;
  basePath?: string;
  authenticated: boolean;
  sessionExpired: boolean;
  role: AppRole | null;
  isAdmin: boolean;
  isDevelopment: boolean;
  loading: {
    session: boolean;
    profile: boolean;
    role: boolean;
    verification: boolean;
  };
  verificationStatus: VerificationStatus;
  onboardingFlags: Record<string, boolean>;
};

function normalizedPath(value: string): string {
  const withoutQuery = value.split(/[?#]/, 1)[0] || '/';
  const withLeadingSlash = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

export function stripBasePath(pathname: string, basePath = ''): string {
  const path = normalizedPath(pathname);
  const base = normalizedPath(basePath);
  if (base !== '/' && (path === base || path.startsWith(`${base}/`))) {
    return path.slice(base.length) || '/';
  }
  const [first, second, ...rest] = path.slice(1).split('/');
  if (first && second && !APP_ROUTE_ROOTS.has(first) && APP_ROUTE_ROOTS.has(second)) {
    return `/${[second, ...rest].join('/')}`;
  }
  return path;
}

function isWithin(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

function homeFor(role: AppRole): string {
  return role === 'driver' ? '/driver' : '/passenger';
}

function isAllowedDriverRoute(pathname: string): boolean {
  return driverRoutes.has(pathname) || /^\/driver\/trip\/[^/]+$/.test(pathname);
}

function isSharedRoute(pathname: string): boolean {
  return SHARED_ROUTES.some((route) => isWithin(pathname, route));
}

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((route) => isWithin(pathname, route));
}

export function getNavigationDecision(input: NavigationDecisionInput): NavigationDecision {
  if (Object.values(input.loading).some(Boolean)) return { kind: 'loading' };

  const pathname = stripBasePath(input.pathname, input.basePath);
  if (isWithin(pathname, '/legal') || isSharedRoute(pathname)) return { kind: 'allow' };
  if (input.isDevelopment && isWithin(pathname, '/dev')) return { kind: 'allow' };
  if (input.isAdmin && isWithin(pathname, '/admin')) return { kind: 'allow' };

  if (!input.authenticated) {
    if (input.sessionExpired) {
      return pathname === '/auth/login'
        ? { kind: 'allow' }
        : { kind: 'redirect', target: '/auth/login' };
    }
    return isPublicRoute(pathname)
      ? { kind: 'allow' }
      : { kind: 'redirect', target: '/splash' };
  }

  if (!input.role) {
    return pathname === '/role'
      ? { kind: 'allow' }
      : { kind: 'redirect', target: '/role' };
  }

  if (pathname === '/role' || isWithin(pathname, '/auth')) {
    return { kind: 'redirect', target: homeFor(input.role) };
  }

  if (isWithin(pathname, '/driver')) {
    if (input.role !== 'driver') return { kind: 'redirect', target: homeFor(input.role) };

    // Verification and onboarding readiness gate online/publish actions, not driver pages.
    if (!isAllowedDriverRoute(pathname)) return { kind: 'redirect', target: '/driver' };
    return { kind: 'allow' };
  }

  if (isWithin(pathname, '/passenger')) {
    return input.role === 'passenger'
      ? { kind: 'allow' }
      : { kind: 'redirect', target: homeFor(input.role) };
  }

  return { kind: 'redirect', target: homeFor(input.role) };
}
