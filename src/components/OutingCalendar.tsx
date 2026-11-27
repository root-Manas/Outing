import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { outingScheduleWindow } from '../services/outingSchedule';
import { Sans, Syne } from './Wordmark';

const column = { width: '14.2857%' } as const;
const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const quickHours = [9, 12, 18] as const;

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
  const setHour = (hour: number) => {
    const next = new Date(date);
    next.setHours(hour, 0, 0, 0);
    onChange(next);
  };

  return (
    <View>
      <View style={{ borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, padding: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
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
                <View style={{ height: 36, width: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? t.accent : 'transparent' }}>
                  <Sans size={14} weight={selected ? '700' : '500'} color={selected ? t.inv : disabled ? t.textDim : t.text}>{day}</Sans>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: t.border }}>
        <View style={{ flex: 1 }}>
          <Sans size={14} weight="700" color={t.text}>Starts at</Sans>
          <Sans size={12} color={t.textMute}>Your local time</Sans>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          {quickHours.map(hour => {
            const selected = date.getHours() === hour && date.getMinutes() === 0;
            return <Pressable key={hour} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`Set time to ${hour}:00`}
              onPress={() => setHour(hour)} style={{ flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: selected ? t.accent : t.border, backgroundColor: selected ? t.accent : t.surfaceHigh, alignItems: 'center', justifyContent: 'center' }}>
              <Sans size={13} weight="700" color={selected ? t.inv : t.text}>{new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric' })}</Sans>
            </Pressable>;
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 12, justifyContent: 'flex-end' }}>
          <Sans size={12} color={t.textMute}>Custom</Sans>
          {timeField('hour')}<Sans size={18} color={t.text}>:</Sans>{timeField('minute')}
        </View>
      </View>
      <Sans size={13} weight="600" color={t.textSub} style={{ marginTop: 14 }}>
        {date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}{' at '}
        {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
      </Sans>
    </View>
  );
}
