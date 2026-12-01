import { formatOutingDistance, outingLocationScore, outingDistanceMeters } from '../src/features/outings/outingDiscovery.ts';

it('ranks a closer pinned venue first and never estimates distance from a city label', () => {
  expect(outingLocationScore('Pune', '', 0)).toBeGreaterThan(outingLocationScore('Pune', '', 5000));
  expect(outingLocationScore('Pune', 'Pune', 300000)).toBe(0);
  expect(outingLocationScore('Pune', 'Race Course, Pune')).toBeGreaterThan(0);
  expect(outingLocationScore('Pune', 'Puneri Cafe')).toBe(0);
  expect(outingLocationScore('पुणे', 'स्टेशन, पुणे')).toBeGreaterThan(0);
  expect(outingLocationScore('', 'Cafe')).toBe(0);
});

it('ranks by actual venue point locally, including legacy private outing pins', () => {
  const distance = (location: string, venuePoint?: { latitude: number; longitude: number }) =>
    outingDistanceMeters(0, 0, {location, venuePoint} as import('../src/store/appStore.ts').Outing);
  expect(distance('Mall', { latitude: 0, longitude: 0.01 })).toBe(1112);
  expect(distance('Cafe @ 0, 0.01')).toBe(1112);
  expect(distance('https://www.google.com/maps/search/?api=1&query=0,0.01')).toBe(1112);
  expect(distance('https://www.google.com/maps/@0,0.01,15z')).toBeUndefined();
  expect(distance('Mall')).toBeUndefined();
  expect(distance('Updated venue @ 0, 0.01', { latitude: 30, longitude: 30 })).toBe(1112);
});

it('labels straight-line distances without inventing a value for a missing point', () => {
  expect(formatOutingDistance(4900)).toBe('4.9 km away');
  expect(formatOutingDistance(999)).toBe('1 km away');
  expect(formatOutingDistance(206)).toBe('200 m away');
  expect(formatOutingDistance(undefined)).toBe('Distance unavailable');
});
