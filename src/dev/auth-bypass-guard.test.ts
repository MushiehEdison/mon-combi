import { describe, expect, it } from 'vitest';
import { isDevBypassEnabled } from './auth-bypass-guard';

describe('development authentication bypass guard', () => {
  it('is active only for a development build with the exact true value', () => {
    expect(isDevBypassEnabled(true, 'true')).toBe(true);
    expect(isDevBypassEnabled(false, 'true')).toBe(false);
    expect(isDevBypassEnabled(true, undefined)).toBe(false);
    expect(isDevBypassEnabled(true, 'TRUE')).toBe(false);
  });
});
