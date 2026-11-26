import { outingLocationScore } from '../src/services/outingDiscovery';

it('ranks a closer pinned venue first and never estimates distance from a city label', () => {
  expect(outingLocationScore('Pune', '', 0)).toBeGreaterThan(outingLocationScore('Pune', '', 5000));
  expect(outingLocationScore('Pune', 'Pune', 300000)).toBe(0);
  expect(outingLocationScore('Pune', 'Race Course, Pune')).toBeGreaterThan(0);
  expect(outingLocationScore('Pune', 'Puneri Cafe')).toBe(0);
  expect(outingLocationScore('पुणे', 'स्टेशन, पुणे')).toBeGreaterThan(0);
  expect(outingLocationScore('', 'Cafe')).toBe(0);
});
