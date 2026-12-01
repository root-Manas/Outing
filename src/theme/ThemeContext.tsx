import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { ThemeTokens, themes } from './tokens.ts';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type AppearancePreference = 'system' | 'light' | 'dark';

interface ThemeContextType {
  preference: AppearancePreference;
  setPreference: (mode: AppearancePreference) => void;
  theme: 'light' | 'dark';
  t: ThemeTokens;
  toggle: () => void;
}

const ThemeCtx = createContext<ThemeContextType>({
  theme: 'light', preference: 'system', setPreference: () => {},
  t: themes.light,
  toggle: () => {},
});

export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemTheme = useColorScheme();
  const [preference, setMode] = useState<AppearancePreference>('system');
  const selected = useRef<AppearancePreference | undefined>(undefined);
  const theme = preference === 'system' ? (systemTheme === 'dark' ? 'dark' : 'light') : preference;
  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem('@outing.theme').then(value => {
      if (mounted && selected.current === undefined && (value === 'dark' || value === 'light')) setMode(value);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  const setPreference = (mode: AppearancePreference) => {
    selected.current = mode;
    setMode(mode);
    void AsyncStorage.setItem('@outing.theme', mode).catch(() => {});
  };
  const toggle = () => setPreference(theme === 'dark' ? 'light' : 'dark');
  const t = themes[theme];
  return (
    <ThemeCtx.Provider value={{ theme, t, toggle, preference, setPreference }}>
      {children}
    </ThemeCtx.Provider>
  );
}
