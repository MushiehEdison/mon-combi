import { describe, expect, it, vi } from 'vitest';
import i18n from '../i18n';
import { formatDate, formatDistance, formatDuration, formatMoney, formatTime, getDoualaDay } from './format';

vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn() },
  Platform: { OS: 'web' },
}));
vi.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'fr' }],
}));

describe('French display formatting', () => {
  it('formats time using the Douala clock', () => expect(formatTime('2026-12-12T07:15:00.000Z')).toBe('8h15'));
  it('formats date in the Africa/Douala time zone', () => expect(formatDate('2026-12-11T23:30:00.000Z')).toBe('samedi 12 décembre'));
  it('formats FCFA without decimal places', () => expect(formatMoney(7000)).toBe('7 000 FCFA'));
  it('formats short and long distances', () => { expect(formatDistance(450)).toBe('450 m'); expect(formatDistance(3200)).toBe('3,2 km'); });
  it('formats duration in minutes', () => expect(formatDuration(360)).toBe('6 min'));
  it('uses calendar days in Douala for query bounds', () => { const day = getDoualaDay(0, new Date('2026-12-11T23:30:00.000Z')); expect(day.key).toBe('2026-12-12'); expect(day.from).toBe('2026-12-11T23:00:00.000Z'); });
  it('formats user-facing values using the active English locale', async () => {
    await i18n.changeLanguage('en');
    try {
      expect(formatTime('2026-12-12T07:15:00.000Z')).toBe('08:15');
      expect(formatDate('2026-12-11T23:30:00.000Z')).toBe('Saturday 12 December');
      expect(formatMoney(7000)).toBe('7,000 FCFA');
      expect(formatDistance(3200)).toBe('3.2 km');
    } finally {
      await i18n.changeLanguage('fr');
    }
  });
});
