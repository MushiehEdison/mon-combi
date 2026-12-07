import { MapTheme } from './types';

export function getMapStyleUrl(theme: MapTheme) {
  const key = process.env.EXPO_PUBLIC_MAPTILER_KEY?.trim();
  if (!key) return null;
  const style = theme === 'sombre' ? 'dataviz-v4-dark' : 'dataviz-v4-light';
  return `https://api.maptiler.com/maps/${style}/style.json?key=${encodeURIComponent(key)}`;
}
