import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { ThemeTokens, themes } from './tokens.ts';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface ThemeContextType {
  theme: 'light' | 'dark';
  t: ThemeTokens;
  toggle: () => void;
}

const ThemeCtx = createContext<ThemeContextType>({
  theme: 'light',
  t: themes.light,
  toggle: () => {},
});

export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemTheme = useColorScheme();
  const [preference, setTheme] = useState<'light' | 'dark' | null>(null);
  const theme = preference ?? (systemTheme === 'dark' ? 'dark' : 'light');
  const selected = useRef<'light' | 'dark' | null>(null);
  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem('@outing.theme').then(value => {
      if (mounted && selected.current === null && (value === 'dark' || value === 'light')) {
        setTheme(value);
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  const t = themes[theme];
  const toggle = () => {
    const next = (selected.current ?? theme) === 'dark' ? 'light' : 'dark';
    selected.current = next;
    setTheme(next);
    void AsyncStorage.setItem('@outing.theme', next).catch(() => {});
  };

  return (
    <ThemeCtx.Provider value={{ theme, t, toggle }}>
      {children}
    </ThemeCtx.Provider>
  );
}
