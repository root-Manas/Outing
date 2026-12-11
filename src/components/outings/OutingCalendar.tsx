import React, { useState } from 'react';
import { Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { localTimeChoices, outingScheduleWindow } from '../../features/outings/outingSchedule.ts';
import { Sans, Syne } from '../Wordmark.tsx';

const column = { width: '14.2857%' } as const;
const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MINUTE_CHOICES = [0, 15, 30, 45] as const;

export function OutingCalendar({ date, onChange }: { date: Date; onChange: (next: Date) => void }) {
  const { t } = useTheme();
  const { min, max } = outingScheduleWindow();
  const [month, setMonth] = useState(() => new Date(date.getFullYear(), date.getMonth(), 1));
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={delta < 0 ? 'Previous month' : 'Next month'}
        disabled={disabled}
        onPress={() => setMonth(next)}
        style={[styles.monthBtn, { opacity: disabled ? 0.25 : 1 }]}
      >
        <Sans size={20} weight="700" color={t.text}>{delta < 0 ? '‹' : '›'}</Sans>
      </Pressable>
    );
  };

  const hours24 = date.getHours();
  const isPm = hours24 >= 12;
  const hour12 = hours24 % 12 || 12;
  const minute = date.getMinutes();

  const shiftHour = (delta: number) => {
    const nextHour = (hours24 + delta + 24) % 24;
    selectTime(date.getFullYear(), date.getMonth(), date.getDate(), nextHour, minute);
  };

  const setPeriod = (pm: boolean) => {
    if (pm === isPm) return;
    const nextHour = pm ? (hours24 + 12) % 24 : (hours24 - 12 + 24) % 24;
    selectTime(date.getFullYear(), date.getMonth(), date.getDate(), nextHour, minute);
  };

  return (
    <View style={[styles.card, { borderColor: t.borderHi, backgroundColor: t.surface }]}>
      <View style={styles.calBody}>
        <View style={styles.monthRow}>
          {monthButton(-1)}
          <Syne size={15} style={{ color: t.text }}>
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </Syne>
          {monthButton(1)}
        </View>
        <View style={styles.weekRow}>
          {weekdays.map(label => (
            <View key={label} style={[column, styles.weekCell]}>
              <Sans size={10} weight="700" color={t.textMute}>{label}</Sans>
            </View>
          ))}
        </View>
        <View style={styles.daysGrid}>
          {Array.from({ length: month.getDay() }, (_, i) => <View key={'blank-' + i} style={column} />)}
          {Array.from({ length: days }, (_, i) => {
            const day = i + 1;
            const cell = new Date(year, monthIndex, day);
            const disabled = cell < min || cell > max;
            const selected = date.getFullYear() === year && date.getMonth() === monthIndex && date.getDate() === day;
            return (
              <Pressable
                key={day}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={cell.toDateString()}
                accessibilityState={{ selected, disabled }}
                onPress={() => selectDay(day)}
                style={[column, styles.dayCell]}
              >
                <View style={[styles.dayPill, { backgroundColor: selected ? t.invBg : 'transparent' }]}>
                  <Sans size={13} weight={selected ? '700' : '500'} color={selected ? t.inv : disabled ? t.textDim : t.text}>
                    {day}
                  </Sans>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.clockSection, { borderTopColor: t.borderHi }]}>
        <View style={styles.clockHeader}>
          <Sans size={12} weight="700" color={t.text} style={styles.clockEyebrow}>
            TIME
          </Sans>
          <View style={styles.hourStepper}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous hour"
              onPress={() => shiftHour(-1)}
              style={[styles.stepBtn, { borderColor: t.borderHi, backgroundColor: t.surface }]}
            >
              <Sans size={15} weight="700" color={t.text}>−</Sans>
            </Pressable>
            <View style={[styles.timeReadout, { borderColor: t.borderHi, backgroundColor: t.surfaceHigh }]}>
              <Sans size={14} weight="700" color={t.text} style={styles.tabular}>
                {String(hour12).padStart(2, '0')}:{String(minute).padStart(2, '0')}
              </Sans>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next hour"
              onPress={() => shiftHour(1)}
              style={[styles.stepBtn, { borderColor: t.borderHi, backgroundColor: t.surface }]}
            >
              <Sans size={15} weight="700" color={t.text}>+</Sans>
            </Pressable>
          </View>
          <View style={[styles.ampmWrap, { borderColor: t.borderHi }]}>
            {(['AM', 'PM'] as const).map(label => {
              const active = (label === 'PM') === isPm;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setPeriod(label === 'PM')}
                  style={[styles.ampmBtn, { backgroundColor: active ? t.invBg : t.surface }]}
                >
                  <Sans size={11} weight="700" color={active ? t.inv : t.text}>{label}</Sans>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.minuteRow}>
          {MINUTE_CHOICES.map(m => {
            const active = minute === m;
            return (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => selectTime(date.getFullYear(), date.getMonth(), date.getDate(), hours24, m)}
                style={[
                  styles.minutePill,
                  { backgroundColor: active ? t.invBg : t.surface, borderColor: t.borderHi },
                ]}
              >
                <Sans size={12} weight="700" color={active ? t.inv : t.text} style={styles.tabular}>
                  :{String(m).padStart(2, '0')}
                </Sans>
              </Pressable>
            );
          })}
        </View>

        {clockError !== '' && (
          <Sans accessibilityLiveRegion="polite" color={t.danger} size={12}>
            {clockError}
          </Sans>
        )}
        {choices.length > 1 && (
          <View style={styles.dstRow}>
            {choices.map((choice, index) => (
              <Pressable
                key={choice.toISOString()}
                accessibilityRole="radio"
                accessibilityState={{ selected: choice.getTimezoneOffset() === date.getTimezoneOffset() }}
                onPress={() => { setClockError(''); onChange(choice); }}
                style={styles.dstBtn}
              >
                <Sans size={12} weight="700" color={choice.getTimezoneOffset() === date.getTimezoneOffset() ? t.text : t.textMute}>
                  {index === 0 ? 'First' : 'Second'} {choice.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })}
                </Sans>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles: Record<string, ViewStyle | TextStyle> = {
  card: { borderRadius: 16, borderWidth: 2, borderBottomWidth: 5, overflow: 'hidden' },
  calBody: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 8 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  monthBtn: { width: 38, height: 34, alignItems: 'center', justifyContent: 'center' },
  weekRow: { flexDirection: 'row', marginBottom: 2 },
  weekCell: { alignItems: 'center' },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { height: 33, alignItems: 'center', justifyContent: 'center' },
  dayPill: { height: 28, width: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  clockSection: { borderTopWidth: 2, padding: 12, gap: 10 },
  clockHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  clockEyebrow: { letterSpacing: 1 },
  hourStepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeReadout: {
    minWidth: 64,
    height: 34,
    borderRadius: 8,
    borderWidth: 2,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabular: { fontVariant: ['tabular-nums'] },
  ampmWrap: { flexDirection: 'row', borderRadius: 8, borderWidth: 2, overflow: 'hidden' },
  ampmBtn: { paddingHorizontal: 10, height: 30, alignItems: 'center', justifyContent: 'center' },
  minuteRow: { flexDirection: 'row', gap: 8 },
  minutePill: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dstRow: { flexDirection: 'row', gap: 12 },
  dstBtn: { minHeight: 36, justifyContent: 'center' },
};
