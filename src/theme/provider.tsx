import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { darkColors, lightColors, ThemeColors, ThemeMode } from './tokens';

type ThemeValue = { mode: ThemeMode; setMode: (mode: ThemeMode) => void; colors: ThemeColors; resolved: 'clair' | 'sombre' };
const ThemeContext = createContext<ThemeValue | null>(null);
const STORAGE_KEY = 'mon-combi-theme';

async function getSavedMode(): Promise<ThemeMode | null> {
  try {
    const value = Platform.OS === 'web' ? globalThis.localStorage?.getItem(STORAGE_KEY) : await SecureStore.getItemAsync(STORAGE_KEY);
    return value === 'clair' || value === 'sombre' || value === 'système' ? value : null;
  } catch { return null; }
}

async function saveMode(mode: ThemeMode) {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(STORAGE_KEY, mode);
    else await SecureStore.setItemAsync(STORAGE_KEY, mode);
  } catch { /* Theme remains active for this session if storage is unavailable. */ }
}

export function ThemeProvider({ children }: React.PropsWithChildren) {
  const systemScheme = useColorScheme();
  // Light is the default look. Dark (or following the system) is an explicit choice made in Settings.
  const [mode, setModeState] = useState<ThemeMode>('clair');
  useEffect(() => { void getSavedMode().then((saved) => { if (saved) setModeState(saved); }); }, []);
  const setMode = useCallback((next: ThemeMode) => { setModeState(next); void saveMode(next); }, []);
  const resolved = mode === 'système' ? (systemScheme === 'dark' ? 'sombre' : 'clair') : mode;
  const value = useMemo(() => ({ mode, setMode, resolved, colors: resolved === 'sombre' ? darkColors : lightColors }), [mode, setMode, resolved]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme doit être utilisé dans ThemeProvider.');
  return value;
}
