import { describe, expect, it } from 'vitest';
import {
  hasMinimumBackgroundDuration,
  MINIMUM_BACKGROUND_DURATION_MS,
} from '../../src/services/update-reload-policy';

describe('update foreground apply timing', () => {
  it('requires at least ten seconds outside the foreground', () => {
    expect(hasMinimumBackgroundDuration(1_000, 10_999)).toBe(false);
    expect(hasMinimumBackgroundDuration(1_000, 1_000 + MINIMUM_BACKGROUND_DURATION_MS)).toBe(true);
  });

  it('does not treat an unknown background start as eligible', () => {
    expect(hasMinimumBackgroundDuration(null, 20_000)).toBe(false);
  });
});
