import { outingVenue, venueWithPin } from '../src/services/outingVenue';
import { outingScheduleWindow, validNewOutingDate } from '../src/services/outingSchedule';

test('tomorrow and the whole last calendar day can be booked', () => {
  const today = new Date(2027, 7, 31, 13);
  const { min, max } = outingScheduleWindow(today);
  expect(min).toEqual(new Date(2027, 8, 1));
  expect(max).toEqual(new Date(2028, 1, 29, 23, 59, 59, 999));
  expect(validNewOutingDate(new Date(2027, 7, 31, 23, 59), today)).toBe(false);
  expect(validNewOutingDate(min, today)).toBe(true);
  expect(validNewOutingDate(max, today)).toBe(true);
  expect(validNewOutingDate(new Date(2028, 2, 1), today)).toBe(false);
});

test('pinned venues preserve their name and open the exact coordinates', () => {
  const label = venueWithPin('River Park', 18.510123, 73.810123);
  expect(outingVenue(label)).toEqual({ label: 'River Park', query: '18.51012, 73.81012' });
  expect(venueWithPin(label, 0, 0)).toBe('River Park @ 0.00000, 0.00000');
  expect(outingVenue('123 Main St').query).toBe('123 Main St');
});
