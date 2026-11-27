/** The host chooses a calendar day in their local time zone. */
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

export function bookingMonths(today = new Date()) {
  const { min, max } = outingScheduleWindow(today);
  const months: Date[] = [];
  for (let month = new Date(min.getFullYear(), min.getMonth(), 1); month <= max;
       month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
    months.push(month);
  }
  return months;
}
