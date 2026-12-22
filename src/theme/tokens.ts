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
    bg: '#080809',
    surface: '#111114',
    surfaceHigh: '#19191E',
    border: '#222228',
    borderHi: '#2E2E36',
    text: '#F2F2F5',
    textSub: '#C8C8D0',
    textMute: '#8E8E98',
    textDim: '#60606A',
    inv: '#0B0B0D',
    invBg: '#ECECF0',
    danger: '#E55353',
    success: '#E2E2E8',
    accent: '#F2F2F5',
    shadow: '#000000',
    overlay: 'rgba(0,0,0,0.78)',
  } as ThemeTokens,
};
