import { describe, expect, it } from 'vitest';
import { formatCameroonPhoneInput, normalizeCameroonPhone } from './phone';

describe('normalizeCameroonPhone', () => {
  it.each(['612345678', '+237612345678', '237 612 345 678', '+237 (612) 345-678'])('%s normalizes', (value) => {
    expect(normalizeCameroonPhone(value)).toBe('+237612345678');
  });

  describe('formatCameroonPhoneInput', () => {
    it.each([
      ['6', '6'],
      ['612', '6 12'],
      ['612345678', '6 12 34 56 78'],
      ['+237 612345678', '6 12 34 56 78'],
      ['00237 612345678', '6 12 34 56 78'],
      ['61234567899', '6 12 34 56 78'],
    ])('formats %s as %s', (value, expected) => {
      expect(formatCameroonPhoneInput(value)).toBe(expected);
    });
  });
  it.each(['512345678', '61234567', '6123456789', 'abc'])('%s is rejected', (value) => {
    expect(normalizeCameroonPhone(value)).toBeNull();
  });
});
