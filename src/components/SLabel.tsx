import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

interface SLabelProps {
  children: string;
  action?: string;
  onAction?: () => void;
}

export function SLabel({ children, action, onAction }: SLabelProps) {
  const { t } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
      <Text
        style={{
          fontFamily: 'Syne_800ExtraBold',
          fontWeight: '800',
          fontSize: 10,
          color: t.textMute,
          letterSpacing: 1.4,
          textTransform: 'uppercase',
        }}
      >
        {children}
      </Text>
      {action && (
        <Pressable onPress={onAction}>
          <Text
            style={{
              fontFamily: 'DMSans_600SemiBold',
              fontSize: 12,
              color: t.text,
              fontWeight: '600',
              textDecorationLine: 'underline',
            }}
          >
            {action}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function Divider() {
  const { t } = useTheme();
  return <View style={{ height: 2, backgroundColor: t.border }} />;
}
