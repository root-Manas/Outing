import { confirmedVenue, searchVenue, outingVenue, venueError, venueMapsUrl, venueWithPin } from '../src/services/outingVenue';
import { bookingMonths, daysToOutingLabel, outingScheduleWindow, validNewOutingDate } from '../src/services/outingSchedule';

test('days to an outing counts local date boundaries', () => {
  const now = new Date(2026, 11, 31, 23, 59);
  expect(daysToOutingLabel(new Date(2027, 0, 1, 0, 1), now)).toBe('1 day');
  expect(daysToOutingLabel(new Date(2026, 11, 31, 6), now)).toBe('Today');
  expect(daysToOutingLabel(new Date(2026, 11, 29, 6), now)).toBe('2 days ago');
});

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

test('booking months start with the next eligible device-local day and stay in calendar order', () => {
  const nov = bookingMonths(new Date(2026, 10, 26, 23, 55));
  expect(nov.map(m => [m.getFullYear(), m.getMonth() + 1])).toEqual([
    [2026,11], [2026,12], [2027,1], [2027,2], [2027,3], [2027,4], [2027,5],
  ]);
  expect(bookingMonths(new Date(2026,11,31))[0]).toEqual(new Date(2027,0,1));
});

test('Maps opens shared short links and place links directly, while addresses open a Maps search', () => {
  const short = 'https://maps.app.goo.gl/AbCd123';
  const place = 'https://www.google.com/maps/place/River+Park/@18.51,73.81,15z';
  expect(venueError(short)).toBeNull();
  expect(venueMapsUrl(short)).toBe(short);
  expect(outingVenue(place).label).toBe('River Park');
  expect(venueMapsUrl(place)).toBe(place);
  expect(venueMapsUrl('10 Main St')).toBe('https://www.google.com/maps/search/?api=1&query=10%20Main%20St');
  expect(venueError('https://maps.app.goo.gl.example.com/place')).toBeTruthy();
  expect(venueError('javascript:alert(1)')).toBeTruthy();
});

it('stores place and search target pins without using a Maps viewport', () => {
  expect(confirmedVenue('https://www.google.com/maps/search/18.51%2C+73.81/')).toBe('Google Maps location @ 18.51000, 73.81000');
  expect(confirmedVenue('https://www.google.com/maps/place/Park/@18,74,12z')).toBeUndefined();
  expect(confirmedVenue('River Park')).toBeUndefined();
});

it('resolves a shared Google Maps short link to its actual place pin', async () => {
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ url: 'https://www.google.com/maps/place/River+Park/data=!3d18.51!4d73.81' } as Response);
  try {
    await expect(searchVenue('https://maps.app.goo.gl/abc')).resolves.toEqual([{ label: 'River Park', latitude: 18.51, longitude: 73.81 }]);
  } finally { request.mockRestore(); }
});
