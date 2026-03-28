import React, { createContext, useContext, useState, ReactNode } from 'react';
import { ThemeTokens, themes } from './tokens';
import { DevLogger } from '../components/dev/DevLogger';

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
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const t = theme === 'dark' ? themes.dark : themes.light;
  const toggle = () => {
    setTheme((currentTheme) => {
      const next = currentTheme === 'light' ? 'dark' : 'light';
      if (__DEV__) {
        DevLogger.logLifecycle(`theme_toggle ${currentTheme} -> ${next}`);
      }
      return next;
    });
  };

  return (
    <ThemeCtx.Provider value={{ theme, t, toggle }}>
      {children}
    </ThemeCtx.Provider>
  );
}
