import { formatCommentTime, initials } from '../src/lib/format';

test('initials keep the first two words and the caller’s empty-name fallback', () => {
  expect(initials('  zoë   álvarez  smith ')).toBe('ZÁ');
  expect(initials('🦊 Club')).toBe('🦊C');
  expect(initials('')).toBe('');
  expect(initials(null,'G')).toBe('G');
});

test('comment age changes at whole-hour and whole-day boundaries', () => {
  jest.useFakeTimers({now: new Date('2026-11-01T00:00:00Z')});
  try {
    const now = Date.now();
    expect(formatCommentTime(now + 60000)).toBe('1m');
    expect(formatCommentTime(now - 59 * 60000)).toBe('59m');
    expect(formatCommentTime(now - 60 * 60000)).toBe('1h');
    expect(formatCommentTime(now - 24 * 3600000)).toBe('1d');
    expect(formatCommentTime(Number.NaN)).toBe('');
  } finally { jest.useRealTimers(); }
});
