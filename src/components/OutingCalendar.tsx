import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { outingScheduleWindow } from '../services/outingSchedule';
import { Sans, Syne } from './Wordmark';

const column = { width: '14.2857%' } as const;
const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function OutingCalendar({ date, onChange }: { date: Date; onChange: (next: Date) => void }) {
  const { t } = useTheme();
  const { min, max } = outingScheduleWindow();
  const [month, setMonth] = useState(() => new Date(date.getFullYear(), date.getMonth(), 1));
  const [editing, setEditing] = useState<'hour' | 'minute' | null>(null);
  const [draft, setDraft] = useState('');
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const selectDay = (day: number) => onChange(new Date(year, monthIndex, day, date.getHours(), date.getMinutes()));
  const monthButton = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1);
    const disabled = next > max || new Date(year, monthIndex + delta + 1, 0) < min;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={delta < 0 ? 'Previous month' : 'Next month'} disabled={disabled}
        onPress={() => setMonth(next)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.25 : 1 }}>
        <Sans size={24} color={t.text}>{delta < 0 ? '‹' : '›'}</Sans>
      </Pressable>
    );
  };
  const timeField = (field: 'hour' | 'minute') => {
    const value = field === 'hour' ? date.getHours() : date.getMinutes();
    const formatted = String(value).padStart(2, '0');
    return (
      <TextInput accessibilityLabel={field === 'hour' ? 'Hour, 24-hour clock' : 'Minute'} keyboardType="number-pad" maxLength={2} selectTextOnFocus
        value={editing === field ? draft : formatted} onFocus={() => { setEditing(field); setDraft(formatted); }}
        onChangeText={input => {
          const digits = input.replace(/[^0-9]/g, '');
          if (Number(digits) > (field === 'hour' ? 23 : 59)) return;
          setDraft(digits);
          if (!digits) return;
          const next = new Date(date);
          if (field === 'hour') next.setHours(Number(digits)); else next.setMinutes(Number(digits));
          onChange(next);
        }} onBlur={() => setEditing(null)}
        style={{ width: 49, minHeight: 44, borderRadius: 10, color: t.text, backgroundColor: t.surfaceHigh,
          fontSize: 18, padding: 4, textAlign: 'center', fontVariant: ['tabular-nums'] }} />
    );
  };

  return (
    <View>
      <View style={{ borderRadius: 16, borderWidth: 1, borderColor: t.border, padding: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {monthButton(-1)}
          <Syne size={16} style={{ color: t.text }}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Syne>
          {monthButton(1)}
        </View>
        <View style={{ flexDirection: 'row', marginVertical: 6 }}>
          {weekdays.map(label => <View key={label} style={[column, { alignItems: 'center' }]}><Sans size={11} color={t.textMute}>{label}</Sans></View>)}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Array.from({ length: month.getDay() }, (_, i) => <View key={'blank-' + i} style={column} />)}
          {Array.from({ length: days }, (_, i) => {
            const day = i + 1;
            const cell = new Date(year, monthIndex, day);
            const disabled = cell < min || cell > max;
            const selected = date.getFullYear() === year && date.getMonth() === monthIndex && date.getDate() === day;
            return (
              <Pressable key={day} disabled={disabled} accessibilityRole="button" accessibilityLabel={cell.toDateString()}
                accessibilityState={{ selected, disabled }} onPress={() => selectDay(day)}
                style={[column, { height: 41, alignItems: 'center', justifyContent: 'center' }]}>
                <View style={{ height: 34, width: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? t.text : 'transparent' }}>
                  <Sans size={14} weight={selected ? '700' : '500'} color={selected ? t.bg : disabled ? t.textDim : t.text}>{day}</Sans>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 16 }}>
        <View style={{ flex: 1 }}>
          <Sans size={14} weight="600" color={t.text}>Start time</Sans>
          <Sans size={12} color={t.textMute}>Local time, 24-hour clock</Sans>
        </View>
        {timeField('hour')}<Sans size={18} color={t.text}>:</Sans>{timeField('minute')}
      </View>
      <Sans size={13} color={t.textSub} style={{ marginTop: 14 }}>
        {date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}{' at '}
        {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
      </Sans>
    </View>
  );
}
