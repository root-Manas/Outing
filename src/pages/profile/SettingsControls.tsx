import React from 'react';
import { Pressable, TextInput, type TextInputProps, View } from 'react-native';
import { Sans } from '../../components/Wordmark.tsx';
import { useTheme } from '../../theme/ThemeContext.tsx';

export function SettingsRow({label, detail, action, selected, danger, disabled}: {
  label: string; detail?: string; action: () => void; selected?: boolean; danger?: boolean; disabled?: boolean;
}) {
  const {t} = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled: !!disabled, selected}}
    disabled={disabled} onPress={action} style={{minHeight: 52, gap: 12, flexDirection: 'row', alignItems: 'center',
      paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.border}}>
    <View style={{flex: 1, gap: 3}}>
      <Sans size={15} weight="600" color={danger ? t.danger : t.text}>{label}</Sans>
      {detail ? <Sans size={13} color={t.textSub}>{detail}</Sans> : null}
    </View>
    <Sans size={16} color={t.textMute}>{selected === undefined ? '›' : selected ? '✓' : ''}</Sans>
  </Pressable>;
}

export function SettingsField({label, ...props}: TextInputProps & {label: string}) {
  const {t} = useTheme();
  return <View style={{gap: 6, marginTop: 12}}>
    <Sans size={13} weight="600" color={t.text}>{label}</Sans>
    <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} {...props}
      style={{minHeight: 46, color: t.text, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, paddingHorizontal: 12}}/>
  </View>;
}
