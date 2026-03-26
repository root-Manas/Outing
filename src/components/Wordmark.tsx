import React from 'react';
import { Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export function Wordmark({ size = 28 }: { size?: number }) {
  const { t } = useTheme();
  return (
    <Text
      style={{
        fontFamily: 'Syne_800ExtraBold',
        fontWeight: '800',
        fontSize: size,
        letterSpacing: -size * 0.04,
        color: t.text,
      }}
    >
      Outing.
    </Text>
  );
}

export function Syne({
  children,
  size = 16,
  style = {},
  ...props
}: {
  children: React.ReactNode;
  size?: number;
  style?: any;
  [key: string]: any;
}) {
  return (
    <Text
      style={[
        {
          fontFamily: 'Syne_800ExtraBold',
          fontWeight: '800',
          fontSize: size,
          lineHeight: size * 1.1,
          letterSpacing: -size * 0.02,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
}

export function Sans({
  children,
  size = 14,
  weight = '400',
  color,
  numberOfLines,
  style = {},
  ...props
}: {
  children: React.ReactNode;
  size?: number;
  weight?: '400' | '500' | '600' | '700';
  color?: string;
  numberOfLines?: number;
  style?: any;
  [key: string]: any;
}) {
  const { t } = useTheme();
  const fontMap: Record<string, string> = {
    '400': 'DMSans_400Regular',
    '500': 'DMSans_500Medium',
    '600': 'DMSans_600SemiBold',
    '700': 'DMSans_700Bold',
  };
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontFamily: fontMap[weight] || 'DMSans_400Regular',
          fontSize: size,
          color: color || t.text,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
