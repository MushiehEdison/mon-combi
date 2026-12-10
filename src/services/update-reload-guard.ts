import { useEffect, useSyncExternalStore } from 'react';

const blockers = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function setUpdateReloadBlocker(key: string, blocked: boolean) {
  const changed = blocked ? !blockers.has(key) : blockers.has(key);
  if (!changed) return;
  if (blocked) blockers.add(key);
  else blockers.delete(key);
  notify();
}

export function getUpdateReloadBlockerCount(excludedKeys: readonly string[] = []) {
  return excludedKeys.length
    ? [...blockers].filter((key) => !excludedKeys.includes(key)).length
    : blockers.size;
}

export function subscribeToUpdateReloadBlockers(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUpdateReloadBlocker(key: string, blocked: boolean) {
  useEffect(() => {
    setUpdateReloadBlocker(key, blocked);
    return () => setUpdateReloadBlocker(key, false);
  }, [blocked, key]);
}

export function useIsUpdateReloadBlocked() {
  return useSyncExternalStore(
    subscribeToUpdateReloadBlockers,
    getUpdateReloadBlockerCount,
    () => 0,
  ) > 0;
}
