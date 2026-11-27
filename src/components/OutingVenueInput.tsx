import React from 'react';
import { TextInput } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export function OutingVenueInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTheme();
  return (
    <TextInput accessibilityLabel="Address or Google Maps link" placeholder="Address or Google Maps link"
      autoCapitalize="none" autoCorrect={false} placeholderTextColor={t.textDim}
      value={value} onChangeText={onChange} maxLength={2048}
      style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text }} />
  );
}
