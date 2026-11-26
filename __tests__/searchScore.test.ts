import { searchScore } from '../src/services/searchScore';

test('exact and prefix names outrank mentions in the venue or group', () => {
  expect(searchScore('Studio', 'Studio')).toBeGreaterThan(searchScore('Studio', 'Studio crew'));
  expect(searchScore('Studio', 'Studio crew')).toBeGreaterThan(searchScore('Studio', 'Coffee', 'at Studio'));
});
test('matches across fields and handles Unicode and @handles', () => {
  expect(searchScore('coffee pune', 'Coffee walk', 'Pune')).toBeGreaterThan(0);
  expect(searchScore('@Alex', 'alex')).toBe(searchScore('Ａｌｅｘ', 'alex'));
  expect(searchScore('coffee delhi', 'Coffee walk', 'Pune')).toBe(-1);
});
