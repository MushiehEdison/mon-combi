export const MINIMUM_BACKGROUND_DURATION_MS = 10_000;

const IMMEDIATE_RELOAD_PATHS = new Set([
  '/',
  '/splash',
  '/intro-1',
  '/intro-2',
  '/role',
  '/auth/login',
  '/auth/signup',
]);

const NOTICE_HIDDEN_PATHS = new Set([
  '/',
  '/splash',
  '/intro-1',
  '/intro-2',
  '/role',
]);

function normalizePathname(pathname: string): string {
  return pathname.replace(/\/\([^/]+\)/g, '').replace(/\/+$/, '') || '/';
}

export function getUpdateRoutePolicy(pathname: string, hasUserDataBlockers: boolean) {
  const route = normalizePathname(pathname);
  return {
    canReloadImmediately: IMMEDIATE_RELOAD_PATHS.has(route) && !hasUserDataBlockers,
    showNotices: !NOTICE_HIDDEN_PATHS.has(route),
  };
}

export function hasMinimumBackgroundDuration(
  backgroundedAt: number | null,
  resumedAt: number,
): boolean {
  return backgroundedAt !== null
    && resumedAt - backgroundedAt >= MINIMUM_BACKGROUND_DURATION_MS;
}
