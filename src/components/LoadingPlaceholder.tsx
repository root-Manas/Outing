import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';

export function LoadingPlaceholder({ label = 'Loading', compact, style }: {
  label?: string; compact?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
      accessibilityState={{ busy: true }} style={[{ alignSelf: 'stretch', padding: compact ? 4 : 16, gap: compact ? 3 : 10 }, style]}>
      <View style={{ height: compact ? 5 : 14, width: compact ? 22 : '60%', borderRadius: 7, backgroundColor: t.surfaceHigh }} />
      <View style={{ height: compact ? 4 : 10, width: compact ? 14 : '38%', borderRadius: 5, backgroundColor: t.border }} />
    </View>
  );
}
