import { describe, expect, it } from 'vitest';
import { createDriverServicePreferencesSchema } from './service-preferences';

const validPreferences = {
  pro: { pickupPointIds: ['akwa'], days: ['lundi'], departureTime: '08:30', seats: '4' },
  partage: { pickupPointIds: ['akwa'], days: ['samedi'], departureTime: '13:00', price: '5000', seats: '4' },
};

describe('driver service preferences', () => {
  const schema = createDriverServicePreferencesSchema(5000, 10000, 4);

  it('accepts route schedules and configured sharing limits', () => {
    expect(schema.parse(validPreferences)).toMatchObject({
      pro: { seats: 4 },
      partage: { seats: 4 },
    });
  });

  it('rejects invalid price, capacity, time, or missing schedule choices', () => {
    expect(schema.safeParse({ ...validPreferences, partage: { ...validPreferences.partage, price: '4999' } }).success).toBe(false);
    expect(schema.safeParse({ ...validPreferences, partage: { ...validPreferences.partage, seats: '5' } }).success).toBe(false);
    expect(schema.safeParse({ ...validPreferences, pro: { ...validPreferences.pro, departureTime: '25:60' } }).success).toBe(false);
    expect(schema.safeParse({ ...validPreferences, pro: { ...validPreferences.pro, days: [] } }).success).toBe(false);
  });
});
