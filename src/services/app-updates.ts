import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import * as Updates from 'expo-updates';
import {
  getUpdateReloadBlockerCount,
  subscribeToUpdateReloadBlockers,
} from './update-reload-guard';
import { hasMinimumBackgroundDuration } from './update-reload-policy';

const MIN_CHECK_INTERVAL_MS = 30 * 60_000;

export function useAppUpdates() {
  const updateInfo = Updates.useUpdates();
  const [downloaded, setDownloaded] = useState(false);
  const lastCheckedAt = useRef(0);
  const checking = useRef(false);
  const downloading = useRef(false);
  const updateAvailable = useRef(false);
  const reloadInProgress = useRef(false);
  const foregroundApplyRequested = useRef(false);
  const isForeground = useRef(AppState.currentState === 'active');
  const backgroundedAt = useRef<number | null>(null);
  const updateReady = downloaded || updateInfo.isUpdatePending;
  const updateReadyRef = useRef(updateReady);
  const pendingUpdateId = updateInfo.downloadedUpdate?.updateId;
  const pendingUpdateIdRef = useRef<string | null>(pendingUpdateId ?? null);
  const lastReloadRequestedForRef = useRef<string | null>(null);
  const enabled = !__DEV__ && Platform.OS !== 'web' && Updates.isEnabled && Boolean(Updates.channel)
    && Updates.channel !== 'development';

  useEffect(() => {
    updateReadyRef.current = updateReady;
  }, [updateReady]);

  useEffect(() => {
    if (pendingUpdateId) pendingUpdateIdRef.current = pendingUpdateId;
  }, [pendingUpdateId]);

  const applyReadyUpdate = useCallback(async () => {
    if (!enabled || !foregroundApplyRequested.current || !updateReadyRef.current
      || !isForeground.current || getUpdateReloadBlockerCount() > 0 || reloadInProgress.current) return;

    const updateId = pendingUpdateIdRef.current;
    if (!updateId) return;
    if (lastReloadRequestedForRef.current === updateId) return;

    foregroundApplyRequested.current = false;
    reloadInProgress.current = true;
    lastReloadRequestedForRef.current = updateId;
    try {
      await Updates.reloadAsync();
    } catch (error) {
      reloadInProgress.current = false;
      if (__DEV__) console.warn('[updates] Redémarrage différé.', error);
    }
  }, [enabled]);

  const downloadAvailableUpdate = useCallback(async () => {
    if (!enabled || !updateAvailable.current || downloading.current
      || reloadInProgress.current || getUpdateReloadBlockerCount() > 0) return;

    downloading.current = true;
    try {
      const result = await Updates.fetchUpdateAsync();
      if (result.isNew) {
        updateAvailable.current = false;
        pendingUpdateIdRef.current = result.manifest.id;
        updateReadyRef.current = true;
        setDownloaded(true);
        // Expo Updates applies a downloaded update on the next cold start if no safe resume occurs first.
        if (foregroundApplyRequested.current) void applyReadyUpdate();
      }
    } catch (error) {
      if (__DEV__) console.warn('[updates] Téléchargement différé.', error);
    } finally {
      downloading.current = false;
    }
  }, [applyReadyUpdate, enabled]);

  const checkForUpdates = useCallback(async (force = false) => {
    if (!enabled || checking.current || reloadInProgress.current) return;
    const now = Date.now();
    if (!force && now - lastCheckedAt.current < MIN_CHECK_INTERVAL_MS) return;
    lastCheckedAt.current = now;
    checking.current = true;
    try {
      const check = await Updates.checkForUpdateAsync();
      updateAvailable.current = check.isAvailable;
      if (check.isAvailable) await downloadAvailableUpdate();
    } catch (error) {
      if (__DEV__) console.warn('[updates] Vérification différée.', error);
    } finally {
      checking.current = false;
    }
  }, [downloadAvailableUpdate, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const initialCheck = setTimeout(() => void checkForUpdates(), 0);
    let wasActive = isForeground.current;
    if (!wasActive) backgroundedAt.current = Date.now();
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') {
        if (wasActive) backgroundedAt.current = Date.now();
        wasActive = false;
        isForeground.current = false;
        return;
      }

      const resumed = !wasActive;
      wasActive = true;
      isForeground.current = true;
      if (!resumed) return;

      if (hasMinimumBackgroundDuration(backgroundedAt.current, Date.now())) {
        foregroundApplyRequested.current = true;
      }
      backgroundedAt.current = null;
      if (foregroundApplyRequested.current) void applyReadyUpdate();
      void checkForUpdates(true);
    });
    return () => {
      clearTimeout(initialCheck);
      subscription.remove();
    };
  }, [applyReadyUpdate, checkForUpdates, enabled]);

  useEffect(() => {
    if (!enabled) return;
    return subscribeToUpdateReloadBlockers(() => {
      if (getUpdateReloadBlockerCount() > 0) return;
      void downloadAvailableUpdate();
      void applyReadyUpdate();
    });
  }, [applyReadyUpdate, downloadAvailableUpdate, enabled]);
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
