import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import * as Updates from 'expo-updates';
import { getUpdateReloadBlockerCount } from './update-reload-guard';

const MIN_CHECK_INTERVAL_MS = 30 * 60_000;

export function useAppUpdates() {
  const updateInfo = Updates.useUpdates();
  const [downloaded, setDownloaded] = useState(false);
  const lastCheckedAt = useRef(0);
  const checking = useRef(false);
  const enabled = !__DEV__ && Platform.OS !== 'web' && Updates.isEnabled && Boolean(Updates.channel)
    && Updates.channel !== 'development';

  const checkForUpdates = useCallback(async (force = false) => {
    if (!enabled || checking.current) return;
    const now = Date.now();
    if (!force && now - lastCheckedAt.current < MIN_CHECK_INTERVAL_MS) return;
    lastCheckedAt.current = now;
    checking.current = true;
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) return;
      const result = await Updates.fetchUpdateAsync();
      if (result.isNew) setDownloaded(true);
    } catch (error) {
      if (__DEV__) console.warn('[updates] Vérification différée.', error);
    } finally {
      checking.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const initialCheck = setTimeout(() => void checkForUpdates(), 0);
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') void checkForUpdates();
    });
    return () => {
      clearTimeout(initialCheck);
      subscription.remove();
    };
  }, [checkForUpdates, enabled]);

  const restart = useCallback(async () => {
    if (!enabled || getUpdateReloadBlockerCount() > 0) return;
    try {
      await Updates.reloadAsync();
    } catch (error) {
      if (__DEV__) console.warn('[updates] Redémarrage différé.', error);
    }
  }, [enabled]);

  return { enabled, ready: downloaded || updateInfo.isUpdatePending, restart };
}

export function compareAppVersions(installed: string, minimum: string): number | null {
  const parse = (version: string) => {
    const match = version.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
    return match
      ? { core: match.slice(1, 4).map(Number), prerelease: match[4]?.split('.') ?? null }
      : null;
  };
  const current = parse(installed);
  const required = parse(minimum);
  if (!current || !required) return null;
  for (let index = 0; index < 3; index += 1) {
    if (current.core[index] !== required.core[index]) return current.core[index] - required.core[index];
  }
  if (!current.prerelease || !required.prerelease) {
    if (current.prerelease !== required.prerelease) return current.prerelease ? -1 : 1;
    return 0;
  }
  for (let index = 0; index < Math.max(current.prerelease.length, required.prerelease.length); index += 1) {
    const currentPart = current.prerelease[index];
    const requiredPart = required.prerelease[index];
    if (currentPart === undefined || requiredPart === undefined) {
      return currentPart === undefined ? -1 : 1;
    }
    if (currentPart === requiredPart) continue;
    const currentNumeric = /^\d+$/.test(currentPart);
    const requiredNumeric = /^\d+$/.test(requiredPart);
    if (currentNumeric && requiredNumeric) {
      if (currentPart.length !== requiredPart.length) return currentPart.length < requiredPart.length ? -1 : 1;
      return currentPart < requiredPart ? -1 : 1;
    }
    if (currentNumeric !== requiredNumeric) return currentNumeric ? -1 : 1;
    return currentPart < requiredPart ? -1 : 1;
  }
  return 0;
}
