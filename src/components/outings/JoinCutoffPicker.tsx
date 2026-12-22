import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans } from '../Wordmark.tsx';

export const JOIN_CUTOFF_PRESETS = [
  { key: 'start', label: 'At start', minutes: 0 },
  { key: '1h', label: '1h before', minutes: 60 },
  { key: '1d', label: '1d before', minutes: 1440 },
  { key: 'custom', label: 'Custom', minutes: -1 },
] as const;

export type CutoffKey = typeof JOIN_CUTOFF_PRESETS[number]['key'];

export interface CutoffState {
  key: CutoffKey;
  customAmount: string;
  customUnit: 'hours' | 'days';
}

export function resolveCutoffState(start: Date, joinClosesAt?: string): CutoffState {
  if (!joinClosesAt) return { key: 'start', customAmount: '12', customUnit: 'hours' };
  const diffMins = Math.round((start.getTime() - new Date(joinClosesAt).getTime()) / 60_000);
  if (!Number.isFinite(diffMins) || diffMins <= 0) return { key: 'start', customAmount: '12', customUnit: 'hours' };
  const preset = JOIN_CUTOFF_PRESETS.find((p) => p.key !== 'custom' && p.minutes === diffMins);
  if (preset) return { key: preset.key, customAmount: '12', customUnit: 'hours' };
  if (diffMins % 1440 === 0) return { key: 'custom', customAmount: String(diffMins / 1440), customUnit: 'days' };
  return { key: 'custom', customAmount: String(Math.max(1, Math.round(diffMins / 60))), customUnit: 'hours' };
}

export function computeJoinClosesAt(start: Date, state: CutoffState): Date | null {
  let mins: number;
  if (state.key !== 'custom') {
    mins = JOIN_CUTOFF_PRESETS.find((p) => p.key === state.key)?.minutes ?? 0;
  } else {
    const raw = Number(state.customAmount);
    if (!Number.isFinite(raw) || raw < 0) return null;
    mins = Math.round(raw * (state.customUnit === 'days' ? 1440 : 60));
  }
  return new Date(start.getTime() - mins * 60_000);
}

export function JoinCutoffPicker({
  start,
  value,
  onChange,
}: {
  start: Date;
  value: CutoffState;
  onChange: (next: CutoffState) => void;
}) {
  const { t } = useTheme();
  const closesAt = computeJoinClosesAt(start, value);

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {JOIN_CUTOFF_PRESETS.map((preset) => {
          const active = value.key === preset.key;
          return (
            <Pressable
              key={preset.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChange({ ...value, key: preset.key })}
              style={{
                flex: 1,
                paddingVertical: 9,
                borderRadius: 10,
                borderWidth: 2,
                borderBottomWidth: 3.5,
                borderColor: t.borderHi,
                backgroundColor: active ? t.invBg : t.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Sans size={12} weight="700" color={active ? t.inv : t.text}>{preset.label}</Sans>
            </Pressable>
          );
        })}
      </View>

      {value.key === 'custom' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
          <TextInput
            accessibilityLabel="Custom close joining value"
            value={value.customAmount}
            onChangeText={(v) => onChange({ ...value, customAmount: v.replace(/\D/g, '').slice(0, 3) })}
            keyboardType="number-pad"
            placeholder="12"
            placeholderTextColor={t.textMute}
            style={{
              width: 64,
              backgroundColor: t.surface,
              borderRadius: 10,
              borderWidth: 2,
              borderBottomWidth: 3.5,
              borderColor: t.borderHi,
              paddingHorizontal: 10,
              paddingVertical: 8,
              color: t.text,
              fontFamily: 'DMSans_2',
              fontSize: 14,
              textAlign: 'center',
            }}
          />
          <View style={{ flexDirection: 'row', borderRadius: 10, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, overflow: 'hidden' }}>
            {(['hours', 'days'] as const).map((unit) => {
              const active = value.customUnit === unit;
              return (
                <Pressable
                  key={unit}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => onChange({ ...value, customUnit: unit })}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    backgroundColor: active ? t.invBg : t.surface,
                  }}
                >
                  <Sans size={12} weight="700" color={active ? t.inv : t.text}>
                    {unit === 'hours' ? 'hrs' : 'days'}
                  </Sans>
                </Pressable>
              );
            })}
          </View>
          <Sans size={12} weight="600" color={t.textSub}>before</Sans>
        </View>
      )}

      {closesAt ? (
        <Sans
          size={12}
          color={closesAt.getTime() <= Date.now() ? t.danger : t.textMute}
          style={{ marginTop: 8 }}
        >
          {closesAt.getTime() <= Date.now()
            ? 'Cutoff time is in the past. Pick a shorter window.'
            : `Joining closes ${closesAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at ${closesAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
        </Sans>
      ) : (
        <Sans size={12} color={t.danger} style={{ marginTop: 8 }}>Enter a valid number.</Sans>
      )}
    </View>
  );
}
