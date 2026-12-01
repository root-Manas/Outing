import { photoFilterMatrix, postPhotoFilters, approximatePostArea, postAreaLabel, readablePostPlace, cropRegion } from '../src/features/media/postMedia.ts';
import { getComposerValidationError } from '../src/features/feed/feedComposerValidation.ts';

it('publishes only a rounded area including equator and west longitudes', () => {
  const area = approximatePostArea({ latitude: 0.0342, longitude: -73.9867 });
  expect(area).toEqual({ latitude: 0, longitude: -74 });
  expect(postAreaLabel(area!)).toBe('Nearby area');
  expect(postAreaLabel({ ...area!, label: 'Indiranagar' })).toBe('Indiranagar');
  expect(readablePostPlace('0.0°N, 74.0°W')).toBe('Nearby area');
});

it('rejects invalid coordinates instead of discarding genuine zeros', () => {
  expect(approximatePostArea({ latitude: 0, longitude: 0 })).toEqual({ latitude: 0, longitude: 0 });
  expect(approximatePostArea({ latitude: NaN, longitude: 0 })).toBeUndefined();
  expect(approximatePostArea({ latitude: 91, longitude: 0 })).toBeUndefined();
});

it('enforces the same caption limit for normal and outing posts', () => {
  expect(
    getComposerValidationError({ composerMode: 'post', draft: 'x'.repeat(501), selectedOutingId: null }),
  ).toBeTruthy();
});

it('bounds portrait crop and swipe positions inside a landscape photo', () => {
  expect(cropRegion(2, 'Portrait', 1, 9, -2)).toEqual({ x: 0.6, y: 0, width: 0.4, height: 1 });
  expect(cropRegion(2, 'Original', 1, 0, 1)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
});


it('renders distinct filter palettes while preserving the original RGB values', () => {
  const samples = [[182, 92, 46], [46, 106, 168], [128, 128, 128]];
  function render(matrix: readonly number[], rgb: number[]) {
    return [0, 4, 8].map(i => Math.round(Math.min(255, Math.max(0,
      rgb[0] * matrix[i] + rgb[1] * matrix[i + 1] + rgb[2] * matrix[i + 2] + matrix[i + 3],
    ))));
  }
  const palettes = postPhotoFilters.map(name => {
    const matrix = photoFilterMatrix(name);
    expect(matrix).toHaveLength(12);
    return samples.map(rgb => render(matrix, rgb));
  });
  expect(palettes[postPhotoFilters.indexOf('Original')]).toEqual(samples);
  expect(new Set(palettes.map(palette => JSON.stringify(palette))).size).toBe(postPhotoFilters.length);
  for (const rgb of palettes[postPhotoFilters.indexOf('Mono')]) expect(new Set(rgb).size).toBe(1);
});
