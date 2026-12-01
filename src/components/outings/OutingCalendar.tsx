import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { localTimeChoices, outingScheduleWindow } from '../../features/outings/outingSchedule.ts';
import { Sans, Syne } from '../Wordmark.tsx';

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
  const [clockError, setClockError] = useState('');
  const choices = localTimeChoices(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes());
  function selectTime(y: number, m: number, day: number, hour: number, minute: number) {
    const times = localTimeChoices(y, m, day, hour, minute);
    if (!times.length) {
      setClockError('That local time is skipped by a clock change. Choose another time.');
      return false;
    }
    setClockError('');
    onChange(times.find(time => time.getTimezoneOffset() === date.getTimezoneOffset()) ?? times[0]);
    return true;
  }
  const selectDay = (day: number) => selectTime(year, monthIndex, day, date.getHours(), date.getMinutes());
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
          if (!selectTime(date.getFullYear(), date.getMonth(), date.getDate(),
            field === 'hour' ? Number(digits) : date.getHours(), field === 'minute' ? Number(digits) : date.getMinutes())) setDraft(formatted);
        }} onBlur={() => setEditing(null)}
        style={{ width: 49, minHeight: 44, borderRadius: 10, color: t.text, backgroundColor: t.surfaceHigh,
          fontSize: 18, padding: 4, textAlign: 'center', fontVariant: ['tabular-nums'] }} />
    );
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
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 8 }}>
          {timeField('hour')}<Sans size={18} color={t.text}>:</Sans>{timeField('minute')}
        </View>
        {clockError !== '' && <Sans accessibilityLiveRegion="polite" color={t.danger} size={12}>{clockError}</Sans>}
        {choices.length > 1 && <View style={{ flexDirection: 'row', gap: 12 }}>
          {choices.map((choice, index) => <Pressable key={choice.toISOString()} accessibilityRole="radio"
            accessibilityState={{ selected: choice.getTimezoneOffset() === date.getTimezoneOffset() }}
            onPress={() => { setClockError(''); onChange(choice); }} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Sans size={13} color={choice.getTimezoneOffset() === date.getTimezoneOffset() ? t.accent : t.textSub}>
              {index === 0 ? 'First' : 'Second'} {choice.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })}
            </Sans>
          </Pressable>)}
        </View>}
      </View>
    </View>
  );
}
