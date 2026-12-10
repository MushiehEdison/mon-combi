import { describe, expect, it } from 'vitest';
import { getUpdateRoutePolicy } from './update-reload-policy';

describe('getUpdateRoutePolicy', () => {
  it.each(['/splash', '/intro-1', '/intro-2', '/role', '/auth/login', '/auth/signup'])(
    'allows a data-free entry route to reload immediately: %s',
    (pathname) => {
      expect(getUpdateRoutePolicy(pathname, false).canReloadImmediately).toBe(true);
    },
  );

  it('normalizes grouped routes and hides notices on intro screens', () => {
    expect(getUpdateRoutePolicy('/(intro)/intro-1', false)).toEqual({
      canReloadImmediately: true,
      showNotices: false,
    });
  });

  it('blocks immediate reload when entry data is present', () => {
    expect(getUpdateRoutePolicy('/role', true).canReloadImmediately).toBe(false);
    expect(getUpdateRoutePolicy('/auth/signup', true).canReloadImmediately).toBe(false);
  });

  it('keeps ordinary screens on the deferred reload path', () => {
    expect(getUpdateRoutePolicy('/settings', false)).toEqual({
      canReloadImmediately: false,
      showNotices: true,
    });
  });
});
