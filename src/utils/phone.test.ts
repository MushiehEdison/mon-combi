import { describe, expect, it } from 'vitest';
import { normalizeCameroonPhone } from './phone';

describe('normalizeCameroonPhone', () => {
  it.each(['612345678', '+237612345678', '237 612 345 678', '+237 (612) 345-678'])('%s normalizes', (value) => {
    expect(normalizeCameroonPhone(value)).toBe('+237612345678');
  });
  it.each(['512345678', '61234567', '6123456789', 'abc'])('%s is rejected', (value) => {
    expect(normalizeCameroonPhone(value)).toBeNull();
  });
});
