import { readPostPoint } from '../src/services/postMedia';
import { outingVenue } from '../src/services/outingVenue';

test('a saved geography pin survives refresh without exposing coordinates in the label', () => {
  const point = { latitude: 18.5, longitude: 73.8 };
  expect(readPostPoint({ type: 'Point', coordinates: [73.8, 18.5] })).toEqual(point);
  expect(readPostPoint('0101000020e610000033333333337352400000000000803240')).toEqual(point);
  expect(outingVenue('18.5, 73.8')).toEqual({ label: 'Pinned location', query: '18.5, 73.8' });
  expect(readPostPoint('0101000020e6100000')).toBeUndefined();
  expect(readPostPoint({ type: 'Point', coordinates: [400, 0] })).toBeUndefined();
});
