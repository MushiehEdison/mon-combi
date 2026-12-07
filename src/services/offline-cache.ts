import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'mon-combi.offline.';

type CacheEntry<T> = { savedAt: number; value: T };

function isNetworkFailure(error: unknown): boolean {
  return error instanceof TypeError ||
    (error instanceof Error && /fetch failed|network request failed|network error|connection timed out/i.test(error.message));
}

export async function fetchWithOfflineCache<T>(
  key: string,
  fetchValue: () => Promise<T>,
): Promise<{ value: T; offline: boolean }> {
  try {
    const value = await fetchValue();
    try {
      await AsyncStorage.setItem(`${PREFIX}${key}`, JSON.stringify({ savedAt: Date.now(), value } satisfies CacheEntry<T>));
    } catch (error) {
      console.error('Impossible de mettre à jour le cache hors connexion.', error);
    }
    return { value, offline: false };
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    try {
      const serialized = await AsyncStorage.getItem(`${PREFIX}${key}`);
      if (serialized) {
        const cached = JSON.parse(serialized) as CacheEntry<T>;
        if (cached && typeof cached === 'object' && 'value' in cached) return { value: cached.value, offline: true };
      }
    } catch (cacheError) {
      console.error('Impossible de lire le cache hors connexion.', cacheError);
    }
    throw error;
  }
}

export async function clearOfflineCache(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  const cachedKeys = keys.filter((key) => key.startsWith(PREFIX));
  if (cachedKeys.length) await AsyncStorage.multiRemove(cachedKeys);
}
