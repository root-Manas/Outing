export function outingScheduleWindow(today = new Date()) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  const min = new Date(year, month, day + 1);
  const lastDay = new Date(year, month + 7, 0).getDate();
  const max = new Date(year, month + 6, Math.min(day, lastDay), 23, 59, 59, 999);
  return { min, max };
}

export function validNewOutingDate(date: Date, today = new Date()) {
  const { min, max } = outingScheduleWindow(today);
  return date >= min && date <= max;
}

export function daysToOutingLabel(start: Date, today: Date) {
  const calendarDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = (calendarDay(start) - calendarDay(today)) / 86_400_000;
  if (!Number.isFinite(days)) return 'Unknown';
  if (days === 0) return 'Today';
  const count = Math.abs(days);
  return `${count} ${count === 1 ? 'day' : 'days'}${days < 0 ? ' ago' : ''}`;
}

export function bookingMonths(today = new Date()) {
  const { min, max } = outingScheduleWindow(today);
  const months: Date[] = [];
  for (let month = new Date(min.getFullYear(), min.getMonth(), 1); month <= max;
       month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
    months.push(month);
  }
  return months;
}

export function outingStart(outing: { date: string; time: string; startTime?: string }) {
  return new Date(outing.startTime || `${outing.date}T${outing.time}`);
}

export function localOutingSchedule(timestamp: string) {
  const start = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    date: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
    time: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
    startTime: timestamp,
  };
}

export function localTimeChoices(year: number, month: number, day: number, hour: number, minute: number) {
  const first = new Date(year, month, day, hour, minute);
  const matches = (date: Date) => date.getFullYear() === year && date.getMonth() === month
    && date.getDate() === day && date.getHours() === hour && date.getMinutes() === minute;
  if (!matches(first)) return [];
  const nextDay = new Date(year, month, day + 1, hour, minute);
  const shift = nextDay.getTimezoneOffset() - first.getTimezoneOffset();
  const second = new Date(first.getTime() + shift * 60_000);
  return shift > 0 && matches(second) ? [first, second] : [first];
}
