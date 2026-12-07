import { useQuery } from '@tanstack/react-query';
import type { MapCoordinate } from '@/features/map/types';

export type PlaceResult = { id: string; name: string; placeName: string; coordinate: MapCoordinate };
type MapTilerFeature = { id?: string; text?: string; place_name?: string; placeName?: string; center?: number[]; geometry?: { coordinates?: number[] } };

export async function searchPlaces(query: string, bias: MapCoordinate | null, signal?: AbortSignal): Promise<PlaceResult[]> {
  const key = process.env.EXPO_PUBLIC_MAPTILER_KEY;
  if (!key) throw new Error('maptiler_configuration');
  const params = new URLSearchParams({ key, country: 'cm', language: 'fr', limit: '8', autocomplete: 'true' });
  if (bias) params.set('proximity', `${bias.longitude},${bias.latitude}`);
  const response = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json?${params.toString()}`, { signal });
  if (!response.ok) throw new Error('geocoding_failed');
  const body = await response.json() as { features?: MapTilerFeature[] };
  return (body.features ?? []).flatMap((feature, index): PlaceResult[] => {
    const coordinates = feature.center ?? feature.geometry?.coordinates;
    const name = feature.text ?? feature.placeName ?? feature.place_name?.split(',')[0];
    const placeName = feature.place_name ?? feature.placeName ?? name;
    if (!coordinates || coordinates.length < 2 || !name || !placeName) return [];
    return [{ id: feature.id ?? `${name}-${index}`, name, placeName, coordinate: { longitude: coordinates[0], latitude: coordinates[1] } }];
  });
}

export function usePlaceSearch(query: string, bias: MapCoordinate | null) {
  const normalized = query.trim();
  return useQuery({
    queryKey: ['place-search', normalized, bias?.latitude, bias?.longitude],
    enabled: normalized.length >= 2,
    staleTime: 60_000,
    queryFn: ({ signal }) => searchPlaces(normalized, bias, signal),
  });
}
