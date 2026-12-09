export const notificationCategories = ['requests', 'trips', 'payments', 'news'] as const;
export type NotificationCategory = (typeof notificationCategories)[number];
export type NotificationPreferences = Record<NotificationCategory, boolean>;

export const defaultNotificationPreferences: NotificationPreferences = {
  requests: false,
  trips: false,
  payments: false,
  news: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseNotificationPreferences(value: string | null): NotificationPreferences | null {
  if (!value) return null;
  if (value === 'true' || value === 'false') {
    const enabled = value === 'true';
    return { requests: enabled, trips: enabled, payments: enabled, news: enabled };
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed) || !notificationCategories.some((category) => typeof parsed[category] === 'boolean')) return null;
    return {
      requests: typeof parsed.requests === 'boolean' ? parsed.requests : defaultNotificationPreferences.requests,
      trips: typeof parsed.trips === 'boolean' ? parsed.trips : defaultNotificationPreferences.trips,
      payments: typeof parsed.payments === 'boolean' ? parsed.payments : defaultNotificationPreferences.payments,
      news: typeof parsed.news === 'boolean' ? parsed.news : defaultNotificationPreferences.news,
    };
  } catch {
    return null;
  }
}
