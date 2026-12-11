import React from 'react';
import { Pressable, StyleSheet, Switch, TextInput, type TextInputProps, View } from 'react-native';
import { Sans } from '../../components/Wordmark.tsx';
import { useTheme } from '../../theme/ThemeContext.tsx';

export function SettingsSectionHeader({ title }: { title: string }) {
  const { t } = useTheme();
  return (
    <Sans size={11} weight="700" color={t.textMute} style={styles.sectionHeader}>
      {title}
    </Sans>
  );
}

export function SettingsRow({
  label,
  detail,
  action,
  selected,
  danger,
  disabled,
  badge,
  valueLabel,
  toggle,
}: {
  label: string;
  detail?: string;
  action: () => void;
  selected?: boolean;
  danger?: boolean;
  disabled?: boolean;
  badge?: string;
  valueLabel?: string;
  toggle?: { value: boolean; onValueChange: (next: boolean) => void; disabled?: boolean };
}) {
  const { t } = useTheme();

  if (toggle) {
    return (
      <View style={[styles.row, { borderBottomColor: t.border }]}>
        <View style={styles.rowText}>
          <Sans size={15} weight="600" color={danger ? t.danger : t.text}>
            {label}
          </Sans>
          {detail ? <Sans size={13} color={t.textSub}>{detail}</Sans> : null}
        </View>
        <Switch
          accessibilityLabel={label}
          value={toggle.value}
          disabled={disabled || toggle.disabled}
          onValueChange={toggle.onValueChange}
          trackColor={{ false: t.borderHi, true: t.accent }}
          thumbColor={t.bg}
        />
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled}
      onPress={action}
      style={[styles.row, { borderBottomColor: t.border }]}
    >
      <View style={styles.rowText}>
        <Sans size={15} weight="600" color={danger ? t.danger : t.text}>
          {label}
        </Sans>
        {detail ? <Sans size={13} color={t.textSub}>{detail}</Sans> : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: t.surfaceHigh, borderColor: t.border }]}>
          <Sans size={12} weight="700" color={t.text}>{badge}</Sans>
        </View>
      ) : null}
      {valueLabel ? <Sans size={13} color={t.textMute}>{valueLabel}</Sans> : null}
      <Sans size={18} color={t.textMute}>
        {selected === undefined ? '›' : selected ? '✓' : ''}
      </Sans>
    </Pressable>
  );
}

export function SettingsField({ label, ...props }: TextInputProps & { label: string }) {
  const { t } = useTheme();
  return (
    <View style={styles.fieldWrap}>
      <Sans size={13} weight="600" color={t.text}>
        {label}
      </Sans>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        style={[
          styles.input,
          { color: t.text, backgroundColor: t.surface, borderColor: t.border },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 4,
  },
  row: {
    minHeight: 54,
    gap: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  rowText: { flex: 1, gap: 3 },
  badge: {
    borderRadius: 6,
    borderWidth: 2,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  fieldWrap: { gap: 6, marginTop: 12 },
  input: {
    minHeight: 46,
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
});
