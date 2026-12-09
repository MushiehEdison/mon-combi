import type { MapProps } from '@maplibre/maplibre-react-native';
import { MapTheme } from './types';

export type MapStyleDefinition = Exclude<MapProps['mapStyle'], string>;
type StyleLoadState =
  | { url: string; attempt: number; status: 'failed' }
  | { url: string; attempt: number; status: 'ready'; style: MapStyleDefinition };

export const MAP_STYLE_IDS: Record<MapTheme, string> = {
  clair: 'streets-v2',
  sombre: 'streets-v2-dark',
};

const styleRequests = new Map<string, Promise<MapStyleDefinition>>();

function getMapTilerKey() {
  const key = process.env.EXPO_PUBLIC_MAPTILER_KEY?.trim();
  return key || null;
}

export function hasMapTilerKey() {
  return getMapTilerKey() !== null;
}

export function getMapStyleUrl(theme: MapTheme) {
  const key = getMapTilerKey();
  if (!key) return null;
  const style = MAP_STYLE_IDS[theme];
  return `https://api.maptiler.com/maps/${style}/style.json?key=${encodeURIComponent(key)}`;
}

export function normalizeMapStyle(style: MapStyleDefinition): MapStyleDefinition {
  const normalized = { ...style, sources: { ...style.sources } };
  for (const [sourceId, source] of Object.entries(normalized.sources)) {
    const hasTileEndpoint = ('url' in source && Boolean(source.url))
      || ('tiles' in source && Array.isArray(source.tiles) && source.tiles.length > 0);
    if (hasTileEndpoint) continue;

    if (normalized.layers.some((layer) => 'source' in layer && layer.source === sourceId)) {
      throw new Error(`MapTiler style source "${sourceId}" has no tile endpoint.`);
    }

    delete normalized.sources[sourceId];
  }
  return normalized;
}

export function loadMapStyle(theme: MapTheme): Promise<MapStyleDefinition> {
  const url = getMapStyleUrl(theme);
  if (!url) return Promise.reject(new Error('MapTiler key is missing.'));

  const cachedRequest = styleRequests.get(url);
  if (cachedRequest) return cachedRequest;

  const request = fetch(url).then(async (response) => {
    if (!response.ok) throw new Error(`MapTiler style request failed with HTTP ${response.status}.`);
    const parsed: unknown = await response.json();
    if (
      !parsed
      || typeof parsed !== 'object'
      || !('sources' in parsed)
      || !parsed.sources
      || typeof parsed.sources !== 'object'
      || !('layers' in parsed)
      || !Array.isArray(parsed.layers)
    ) {
      throw new Error('MapTiler returned an invalid style.');
    }

    return normalizeMapStyle(parsed as MapStyleDefinition);
  });

  styleRequests.set(url, request);
  void request.catch(() => styleRequests.delete(url));
  return request;
}

export function isStyleLoadFailed(state: StyleLoadState | null, url: string | null, attempt: number) {
  return Boolean(state && url && state.url === url && state.attempt === attempt && state.status === 'failed');
}

export function getLoadedMapStyle(state: StyleLoadState | null, url: string | null, attempt: number) {
  return state && url && state.url === url && state.attempt === attempt && state.status === 'ready'
    ? state.style
    : null;
}

export type { StyleLoadState };
