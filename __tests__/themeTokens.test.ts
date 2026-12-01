import { themes } from '../src/theme/tokens.ts';

it('uses one brand accent in light and dark mode', () => {
  expect(themes.light.accent).toBe(themes.dark.accent);
});
