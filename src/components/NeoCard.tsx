import React from 'react';
import { View, Pressable, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';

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
          borderBottomWidth: 5,
          borderColor: invert ? t.inv : t.borderHi,
          borderRadius: 16,
        },
        style,
      ]}
    >
      {children}
    </Wrapper>
  );
}
