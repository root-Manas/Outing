export interface ThemeTokens {
  bg: string;
  surface: string;
  surfaceHigh: string;
  border: string;
  borderHi: string;
  text: string;
  textSub: string;
  textMute: string;
  textDim: string;
  inv: string;
  invBg: string;
  danger: string;
  success: string;
  accent: string;
  shadow: string;
  overlay: string;
}

export const sp = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

export const themes = {
  light: {
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceHigh: '#F4F4F4',
    border: '#E5E5E5',
    borderHi: '#000000',
    text: '#000000',
    textSub: '#262626',
    textMute: '#525252',
    textDim: '#737373',
    inv: '#FFFFFF',
    invBg: '#000000',
    danger: '#DC2626',
    success: '#000000',
    accent: '#000000',
    shadow: '#000000',
    overlay: 'rgba(0,0,0,0.45)',
  } as ThemeTokens,
  dark: {
    bg: '#000000',
    surface: '#0E0E0E',
    surfaceHigh: '#1C1C1C',
    border: '#2E2E2E',
    borderHi: '#FFFFFF',
    text: '#FFFFFF',
    textSub: '#E5E5E5',
    textMute: '#A3A3A3',
    textDim: '#737373',
    inv: '#000000',
    invBg: '#FFFFFF',
    danger: '#EF4444',
    success: '#FFFFFF',
    accent: '#FFFFFF',
    shadow: '#FFFFFF',
    overlay: 'rgba(0,0,0,0.75)',
  } as ThemeTokens,
};
