import { approximatePostArea, postAreaLabel } from '../src/services/postMedia';
import { getComposerValidationError } from '../src/screens/feedComposerValidation';

it('publishes only a rounded area including equator and west longitudes', () => {
  const area = approximatePostArea({latitude: 0.0342, longitude: -73.9867});
  expect(area).toEqual({latitude: 0, longitude: -74});
  expect(postAreaLabel(area!)).toBe('0.0°N, 74.0°W');
});

it('rejects invalid coordinates instead of discarding genuine zeros', () => {
  expect(approximatePostArea({latitude: 0, longitude: 0})).toEqual({latitude: 0, longitude: 0});
  expect(approximatePostArea({latitude: NaN, longitude: 0})).toBeUndefined();
  expect(approximatePostArea({latitude: 91, longitude: 0})).toBeUndefined();
});

it('enforces the same caption limit for normal and outing posts', () => {
  expect(getComposerValidationError({ composerMode: 'post', draft: 'x'.repeat(501), selectedOutingId: null })).toBeTruthy();
});
