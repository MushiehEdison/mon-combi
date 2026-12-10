import i18n from '../i18n';

const TIME_ZONE = 'Africa/Douala';

function getLocale(): string {
  return i18n.resolvedLanguage === 'en' ? 'en-GB' : 'fr-FR';
}

export function formatTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat(getLocale(), {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '0';
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
  return i18n.resolvedLanguage === 'en' ? `${hour}:${minute}` : `${Number(hour)}h${minute}`;
}

export function formatDate(value: string | Date): string {
  return new Intl.DateTimeFormat(getLocale(), { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' }).format(value instanceof Date ? value : new Date(value));
}

export function formatMoney(value: number): string {
  const amount = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 }).format(value);
  return `${amount} FCFA`;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${new Intl.NumberFormat(getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(meters / 1000)} km`;
}

export function formatDuration(seconds: number): string {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

/** Date key and day bounds are computed in Douala's fixed UTC+1 time zone. */
export function getDoualaDay(offsetDays = 0, now = new Date()): { key: string; from: string; to: string } {
  const localDay = new Date(now.getTime() + 60 * 60 * 1000);
  localDay.setUTCHours(0, 0, 0, 0);
  localDay.setUTCDate(localDay.getUTCDate() + offsetDays);
  const key = `${localDay.getUTCFullYear()}-${String(localDay.getUTCMonth() + 1).padStart(2, '0')}-${String(localDay.getUTCDate()).padStart(2, '0')}`;
  const from = new Date(`${key}T00:00:00+01:00`);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { key, from: from.toISOString(), to: to.toISOString() };
}
