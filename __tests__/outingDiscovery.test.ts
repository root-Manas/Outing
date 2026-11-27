import { outingLocationScore, outingDistanceMeters } from '../src/services/outingDiscovery';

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
    outingDistanceMeters(0, 0, {location, venuePoint} as import('../src/store/appStore').Outing);
  expect(distance('Mall', { latitude: 0, longitude: 0.01 })).toBe(1112);
  expect(distance('Cafe @ 0, 0.01')).toBe(1112);
  expect(distance('Mall')).toBeUndefined();
});
