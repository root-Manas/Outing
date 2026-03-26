import React from 'react';
import { View, Pressable, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

interface NeoCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  invert?: boolean;
}

export function NeoCard({ children, style, onPress, invert }: NeoCardProps) {
  const { t } = useTheme();

  const Wrapper = onPress ? Pressable : View;

  return (
    <Wrapper
      onPress={onPress}
      style={[
        {
          backgroundColor: invert ? t.invBg : t.surface,
          borderWidth: 2,
          borderColor: invert ? t.inv : t.border,
          borderRadius: 0,
          // Neo-brutalist shadow — uses softer shadow color in dark mode
          shadowColor: invert ? t.bg : t.shadow,
          shadowOffset: { width: 4, height: 4 },
          shadowOpacity: 1,
          shadowRadius: 0,
          elevation: 4,
        },
        style,
      ]}
    >
      {children}
    </Wrapper>
  );
}
