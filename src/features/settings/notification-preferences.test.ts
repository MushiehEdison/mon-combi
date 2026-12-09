import { describe, expect, it } from 'vitest';
import { defaultNotificationPreferences, parseNotificationPreferences } from './notification-preferences';

describe('notification preferences', () => {
  it('migrates the previous single on/off setting to all categories', () => {
    expect(parseNotificationPreferences('true')).toEqual({
      requests: true,
      trips: true,
      payments: true,
      news: true,
    });
    expect(parseNotificationPreferences('false')).toEqual(defaultNotificationPreferences);
  });

  it('parses category settings and defaults omitted categories to off', () => {
    expect(parseNotificationPreferences('{"requests":true,"payments":true}')).toEqual({
      requests: true,
      trips: false,
      payments: true,
      news: false,
    });
  });

  it('rejects empty or malformed stored values', () => {
    expect(parseNotificationPreferences(null)).toBeNull();
    expect(parseNotificationPreferences('not-json')).toBeNull();
    expect(parseNotificationPreferences('{"unrelated":true}')).toBeNull();
  });
});
