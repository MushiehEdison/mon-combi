import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWithOfflineCache } from './offline-cache';

const storage = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  getAllKeys: vi.fn(),
  multiRemove: vi.fn(),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));

describe('offline cache fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses cached data for network failures', async () => {
    storage.getItem.mockResolvedValue(JSON.stringify({ savedAt: Date.now(), value: ['cached'] }));

    await expect(fetchWithOfflineCache('history', async () => {
      throw new TypeError('Network request failed');
    })).resolves.toEqual({ value: ['cached'], offline: true });
  });

  it('does not mask authorization or server errors with cached data', async () => {
    const error = Object.assign(new Error('Permission denied'), { code: '42501' });
    await expect(fetchWithOfflineCache('history', async () => {
      throw error;
    })).rejects.toBe(error);
    expect(storage.getItem).not.toHaveBeenCalled();
  });
});
