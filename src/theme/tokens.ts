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

/** Consistent spacing scale used across all screens */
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
    bg: '#ffffff',
    surface: '#fafafa',
    surfaceHigh: '#f4f4f5',
    border: '#e4e4e7',
    borderHi: '#d4d4d8',
    text: '#18181b',
    textSub: '#3f3f46',
    textMute: '#71717a',
    textDim: '#a1a1aa',
    inv: '#ffffff', // Inverted text (white on black button)
    invBg: '#18181b', // Inverted background (black button)
    danger: '#ef4444',
    success: '#22c55e',
    // One warm brand accent across themes keeps selection and status cues
    // recognisable when the device appearance changes.
    accent: '#D98543',
    shadow: 'rgba(0,0,0,0.06)',
    overlay: 'rgba(0,0,0,0.4)',
  } as ThemeTokens,
  dark: {
    bg: '#0C0B0A',
    surface: '#161412',
    surfaceHigh: '#211E1B',
    border: '#322E2A',
    borderHi: '#48433D',
    text: '#F5EFE6',
    textSub: '#D6CFC4',
    textMute: '#A8A196',
    textDim: '#7D776E',
    inv: '#0C0B0A',
    invBg: '#F5EFE6',
    danger: '#E05A47',
    success: '#4A9260',
    accent: '#D98543',
    shadow: 'rgba(0,0,0,0.6)',
    overlay: 'rgba(0,0,0,0.7)',
  } as ThemeTokens,
};
