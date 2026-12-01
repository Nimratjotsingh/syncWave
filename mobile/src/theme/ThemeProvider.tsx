import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, ColorSchemeName, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../lib/config';
import { themeForScheme, type ColorScheme, type Theme, type ThemeMode } from './tokens';

export interface ThemeContextValue {
  theme: Theme;
  scheme: ColorScheme;
  mode: ThemeMode;
  /** When false, glass surfaces use solid translucent fills instead of blur. */
  blurEnabled: boolean;
  setMode: (mode: ThemeMode) => void;
  setBlurEnabled: (enabled: boolean) => void;
  toggleScheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveScheme(mode: ThemeMode, system: ColorSchemeName | null): ColorScheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return system === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [blurEnabled, setBlurEnabledState] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.multiGet([STORAGE_KEYS.theme, `${STORAGE_KEYS.theme}.blur`])
      .then((entries) => {
        if (cancelled) return;
        const [storedMode, storedBlur] = entries.map(([, value]) => value);
        if (storedMode === 'light' || storedMode === 'dark' || storedMode === 'system') {
          setModeState(storedMode);
        }
        if (storedBlur !== null) setBlurEnabledState(storedBlur !== 'false');
        setHydrated(true);
      })
      .catch(() => setHydrated(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void AsyncStorage.setItem(STORAGE_KEYS.theme, next);
  }, []);

  const setBlurEnabled = useCallback((enabled: boolean) => {
    setBlurEnabledState(enabled);
    void AsyncStorage.setItem(`${STORAGE_KEYS.theme}.blur`, String(enabled));
  }, []);

  const scheme = resolveScheme(mode, systemScheme);

  // Appearance changes take effect immediately when following the system.
  useEffect(() => {
    if (mode !== 'system') return;
    const sub = Appearance.addChangeListener(() => setModeState('system'));
    return () => sub.remove();
  }, [mode]);

  const theme = useMemo(() => themeForScheme(scheme), [scheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      scheme,
      mode,
      blurEnabled,
      setMode,
      setBlurEnabled,
      toggleScheme: () => setMode(scheme === 'dark' ? 'light' : 'dark'),
    }),
    [theme, scheme, mode, blurEnabled, setMode, setBlurEnabled],
  );

  // Avoid a theme flash before the stored preference is loaded.
  if (!hydrated) return null;

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

export function useThemeColors() {
  return useTheme().theme.colors;
}
