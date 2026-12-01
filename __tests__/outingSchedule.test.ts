import { confirmedVenue, savedVenue, venueInputText, searchVenue, outingVenue, venueError, venueMapsUrl, venueWithPin } from '../src/features/outings/outingVenue.ts';
import { bookingMonths, daysToOutingLabel, localOutingSchedule, localTimeChoices, outingStart, outingScheduleWindow, validNewOutingDate } from '../src/features/outings/outingSchedule.ts';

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
  expect(confirmedVenue('https://www.google.com/maps/search/18.51%2C+73.81/')).toBe('Pinned location @ 18.51000, 73.81000');
  expect(confirmedVenue('https://www.google.com/maps/place/Park/@18,74,12z')).toBeUndefined();
  expect(confirmedVenue('River Park')).toBeUndefined();
});

it('resolves a shared Google Maps short link to its actual place pin', async () => {
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ url: 'https://www.google.com/maps/place/River+Park/data=!3d18.51!4d73.81' } as Response);
  try {
    await expect(searchVenue('https://maps.app.goo.gl/abc')).resolves.toEqual([{ label: 'River Park', latitude: 18.51, longitude: 73.81 }]);
  } finally { request.mockRestore(); }
});

it('keeps searchable addresses and unresolved links intact across edits and map opens', () => {
  for (const text of ['77 River Road, Pune', 'https://maps.app.goo.gl/ABC123']) {
    expect(savedVenue(text)).toBe(text);
    expect(confirmedVenue(text)).toBeUndefined();
    expect(venueMapsUrl(savedVenue(text))).toBe(venueMapsUrl(text));
  }
  expect(venueError('91, 181')).toBeTruthy();
  expect(venueInputText('Meet here\nhttps://maps.app.goo.gl/ABC123')).toBe('https://maps.app.goo.gl/ABC123');
});

it('selects the actual directions destination and ignores camera positions', () => {
  const pin = savedVenue('https://www.google.com/maps/dir/12,34/22,33/18.51,73.81/@0,0,12z');
  expect(outingVenue(pin).query).toBe('18.51000, 73.81000');
  expect(outingVenue('https://www.google.com/maps/dir/?api=1&destination=River+Road').label).toBe('River Road');
  expect(outingVenue('https://www.google.com/maps/search/River+Road').label).toBe('River Road');
  expect(confirmedVenue('https://www.google.com/maps/search/@18.51,73.81,12z')).toBeUndefined();
});

it('offers only real wall-clock times and keeps the original instant through a venue edit', () => {
  const spring = localTimeChoices(2027, 2, 14, 2, 30);
  expect(spring.map(time => time.getHours())).toEqual(new Date(2027, 2, 14, 2, 30).getHours() === 2 ? [2] : []);
  const fall = localTimeChoices(2026, 10, 1, 1, 30);
  const atMidnight = new Date(2026, 10, 1, 0).getTimezoneOffset();
  const atNoon = new Date(2026, 10, 1, 12).getTimezoneOffset();
  const possibleRepeat = new Date(fall[0].getTime() + (atNoon - atMidnight) * 60_000);
  expect(fall).toHaveLength(atNoon > atMidnight && possibleRepeat.getHours() === 1 && possibleRepeat.getMinutes() === 30 ? 2 : 1);
  for (const time of fall) {
    const saved = localOutingSchedule(time.toISOString());
    expect(outingStart(saved).getTime()).toBe(time.getTime());
    expect(saved.time).toBe('01:30');
  }
});

it('preserves the named Maps place when the query also contains its destination pin', () => {
  const link = 'https://www.google.com/maps/place/River+Park/?q=18.51,73.81';
  expect(savedVenue(link)).toBe('River Park @ 18.51000, 73.81000');
  expect(outingVenue(link).label).toBe('River Park');
});

it('treats decimal and integer query pins alike without storing a coordinate as a place name', () => {
  const link = 'https://maps.google.com/?q=loc:18,73';
  expect(outingVenue(link).label).toBe('Pinned location');
  expect(savedVenue(link)).toBe('Pinned location @ 18.00000, 73.00000');
});
