import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
export type ActiveRole = 'passenger' | 'driver';
type State = { activeRole: ActiveRole | null; hydrated: boolean; setActiveRole: (role: ActiveRole) => void; clear: () => void; setHydrated: (value: boolean) => void };
const storage: StateStorage = {
  getItem: async (key) => Platform.OS === 'web' ? (typeof window === 'undefined' ? null : window.localStorage.getItem(key)) : SecureStore.getItemAsync(key),
  setItem: async (key, value) => { if (Platform.OS === 'web') { if (typeof window !== 'undefined') window.localStorage.setItem(key, value); } else await SecureStore.setItemAsync(key, value); },
  removeItem: async (key) => { if (Platform.OS === 'web') { if (typeof window !== 'undefined') window.localStorage.removeItem(key); } else await SecureStore.deleteItemAsync(key); },
};
export const useActiveRole = create<State>()(persist((set) => ({ activeRole: null, hydrated: false, setActiveRole: (activeRole) => set({ activeRole }), clear: () => set({ activeRole: null }), setHydrated: (hydrated) => set({ hydrated }) }), {
  name: 'mon-combi-active-role', storage: createJSONStorage(() => storage), partialize: ({ activeRole }) => ({ activeRole }) as State, onRehydrateStorage: () => (state) => state?.setHydrated(true),
}));
