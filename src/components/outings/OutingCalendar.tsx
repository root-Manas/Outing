import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { localTimeChoices, outingScheduleWindow } from '../../features/outings/outingSchedule.ts';
import { Sans, Syne } from '../Wordmark.tsx';

const column = { width: '14.2857%' } as const;
const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MINUTE_CHOICES = [0, 15, 30, 45] as const;

function dayStamp(d: Date) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function fmtShortDay(d: Date) {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fmtShortTime(d: Date) {
  const h = d.getHours() % 12 || 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}

export function OutingCalendar({
  date,
  onChange,
  rangeMode = false,
  endDate,
  onRangeChange,
}: {
  date: Date;
  onChange?: (next: Date) => void;
  rangeMode?: boolean;
  endDate?: Date;
  onRangeChange?: (start: Date, end: Date) => void;
}) {
  const { t } = useTheme();
  const { min, max } = outingScheduleWindow();
  const [month, setMonth] = useState(() => new Date(date.getFullYear(), date.getMonth(), 1));
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const [clockError, setClockError] = useState('');
  const [activeClock, setActiveClock] = useState<'start' | 'end'>('start');
  const resolvedEnd = endDate ?? date;
  const activeDate = rangeMode && activeClock === 'end' ? resolvedEnd : date;
  const choices = localTimeChoices(activeDate.getFullYear(), activeDate.getMonth(), activeDate.getDate(), activeDate.getHours(), activeDate.getMinutes());
  const gridLayout = useRef({ width: 0, height: 0 });
  const dragAnchor = useRef<Date | null>(null);

  const emitSingle = (nextStart: Date) => {
    onChange?.(nextStart);
    if (rangeMode) {
      const nextEnd = nextStart > resolvedEnd ? new Date(nextStart.getTime() + 2 * 3600_000) : resolvedEnd;
      onRangeChange?.(nextStart, nextEnd);
    }
  };

  function selectTime(y: number, m: number, day: number, hour: number, minute: number) {
    const times = localTimeChoices(y, m, day, hour, minute);
    if (!times.length) {
      setClockError('That local time is skipped by a clock change. Choose another time.');
      return false;
    }
    setClockError('');
    const picked = times.find(time => time.getTimezoneOffset() === activeDate.getTimezoneOffset()) ?? times[0];
    if (rangeMode && activeClock === 'end') {
      const nextEnd = picked < date ? new Date(date) : picked;
      onRangeChange?.(date, nextEnd);
    } else {
      emitSingle(picked);
    }
    return true;
  }

  const applyRangeDays = (anchor: Date, target: Date) => {
    const [firstDay, lastDay] = dayStamp(anchor) <= dayStamp(target) ? [anchor, target] : [target, anchor];
    const nextStart = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate(), date.getHours(), date.getMinutes());
    const nextEnd = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate(), resolvedEnd.getHours(), resolvedEnd.getMinutes());
    const clampedEnd = nextEnd < nextStart ? new Date(nextStart.getTime() + 2 * 3600_000) : nextEnd;
    onChange?.(nextStart);
    onRangeChange?.(nextStart, clampedEnd);
  };

  const selectDay = (day: number) => {
    const tapped = new Date(year, monthIndex, day);
    if (!rangeMode) {
      selectTime(year, monthIndex, day, date.getHours(), date.getMinutes());
      return;
    }
    const startStamp = dayStamp(date);
    const endStamp = dayStamp(resolvedEnd);
    const tapStamp = dayStamp(tapped);
    if (startStamp !== endStamp || tapStamp < startStamp) {
      applyRangeDays(tapped, tapped);
    } else {
      applyRangeDays(date, tapped);
    }
  };

  const totalSlots = month.getDay() + days;
  const rowsCount = Math.max(1, Math.ceil(totalSlots / 7));

  const dayFromLocation = (x: number, y: number): Date | null => {
    const { width, height } = gridLayout.current;
    if (width <= 0 || height <= 0) return null;
    const col = Math.max(0, Math.min(6, Math.floor((x / width) * 7)));
    const row = Math.max(0, Math.min(rowsCount - 1, Math.floor((y / height) * rowsCount)));
    const day = row * 7 + col - month.getDay() + 1;
    if (day < 1 || day > days) return null;
    const cell = new Date(year, monthIndex, day);
    if (cell < min || cell > max) return null;
    return cell;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          rangeMode && (Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6),
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const cell = dayFromLocation(locationX, locationY);
          dragAnchor.current = cell;
        },
        onPanResponderMove: (evt) => {
          if (!rangeMode) return;
          const { locationX, locationY } = evt.nativeEvent;
          const cell = dayFromLocation(locationX, locationY);
          if (!cell) return;
          if (!dragAnchor.current) dragAnchor.current = cell;
          applyRangeDays(dragAnchor.current, cell);
        },
        onPanResponderRelease: () => {
          dragAnchor.current = null;
        },
        onPanResponderTerminate: () => {
          dragAnchor.current = null;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rangeMode, year, monthIndex, days, rowsCount, date, resolvedEnd],
  );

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

  const hours24 = activeDate.getHours();
  const isPm = hours24 >= 12;
  const hour12 = hours24 % 12 || 12;
  const minute = activeDate.getMinutes();

  const shiftHour = (delta: number) => {
    const nextHour = (hours24 + delta + 24) % 24;
    selectTime(activeDate.getFullYear(), activeDate.getMonth(), activeDate.getDate(), nextHour, minute);
  };

  const setPeriod = (pm: boolean) => {
    if (pm === isPm) return;
    const nextHour = pm ? (hours24 + 12) % 24 : (hours24 - 12 + 24) % 24;
    selectTime(activeDate.getFullYear(), activeDate.getMonth(), activeDate.getDate(), nextHour, minute);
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
        {rangeMode && (
          <View style={[styles.rangeSummary, { borderColor: t.border, backgroundColor: t.surfaceHigh }]}>
            <Sans size={12} weight="700" color={t.text}>
              {dayStamp(date) === dayStamp(resolvedEnd)
                ? fmtShortDay(date)
                : `${fmtShortDay(date)} – ${fmtShortDay(resolvedEnd)}`}
            </Sans>
            <Sans size={11} color={t.textMute}>
              Drag or tap dates · {fmtShortTime(date)} – {fmtShortTime(resolvedEnd)}
            </Sans>
          </View>
        )}
        <View
          style={styles.daysGrid}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            gridLayout.current = { width, height };
          }}
          {...(rangeMode ? panResponder.panHandlers : {})}
        >
          {Array.from({ length: month.getDay() }, (_, i) => <View key={'blank-' + i} style={column} />)}
          {Array.from({ length: days }, (_, i) => {
            const day = i + 1;
            const cell = new Date(year, monthIndex, day);
            const disabled = cell < min || cell > max;
            const cellStamp = dayStamp(cell);
            const startStamp = dayStamp(date);
            const endStamp = dayStamp(resolvedEnd);
            const isStart = cellStamp === startStamp;
            const isEnd = rangeMode && cellStamp === endStamp;
            const inRange = rangeMode && cellStamp > startStamp && cellStamp < endStamp;
            const selected = isStart || isEnd;
            return (
              <Pressable
                key={day}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={cell.toDateString()}
                accessibilityState={{ selected, disabled }}
                onPress={() => selectDay(day)}
                style={[column, styles.dayCell, inRange ? { backgroundColor: t.surfaceHigh } : null]}
              >
                <View style={[styles.dayPill, { backgroundColor: selected ? t.invBg : 'transparent' }]}>
                  <Sans size={13} weight={selected || inRange ? '700' : '500'} color={selected ? t.inv : disabled ? t.textDim : t.text}>
                    {day}
                  </Sans>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.clockSection, { borderTopColor: t.borderHi }]}>
        {rangeMode && (
          <View style={styles.clockToggleRow}>
            {(['start', 'end'] as const).map(kind => {
              const active = activeClock === kind;
              const target = kind === 'start' ? date : resolvedEnd;
              return (
                <Pressable
                  key={kind}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setActiveClock(kind)}
                  style={[
                    styles.clockToggleBtn,
                    { borderColor: t.borderHi, backgroundColor: active ? t.invBg : t.surface },
                  ]}
                >
                  <Sans size={11} weight="700" color={active ? t.inv : t.text}>
                    {kind === 'start' ? 'START' : 'END'} · {fmtShortTime(target)}
                  </Sans>
                </Pressable>
              );
            })}
          </View>
        )}
        <View style={styles.clockHeader}>
          <Sans size={12} weight="700" color={t.text} style={styles.clockEyebrow}>
            {rangeMode ? (activeClock === 'start' ? 'START' : 'END') : 'TIME'}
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
                onPress={() => selectTime(activeDate.getFullYear(), activeDate.getMonth(), activeDate.getDate(), hours24, m)}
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
                accessibilityState={{ selected: choice.getTimezoneOffset() === activeDate.getTimezoneOffset() }}
                onPress={() => {
                  setClockError('');
                  if (rangeMode && activeClock === 'end') onRangeChange?.(date, choice);
                  else emitSingle(choice);
                }}
                style={styles.dstBtn}
              >
                <Sans size={12} weight="700" color={choice.getTimezoneOffset() === activeDate.getTimezoneOffset() ? t.text : t.textMute}>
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
  rangeSummary: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 8,
    gap: 2,
  },
  clockToggleRow: { flexDirection: 'row', gap: 8 },
  clockToggleBtn: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
};
