import { makeShareUrl, parseShareUrl } from '../src/features/people/shareTarget.ts';

const host = 'links.example.com';
const id = 'e840faf8-5d03-4b48-b8ad-c98e7fe07f27';

test.each([['post', 42], ['outing', 2], ['group', 1], ['profile', id], ['invite', undefined]] as const)(
  'routes authenticated %s shares through the same target in either link format', (kind, key) => {
    for (const domain of [host, '']) {
      const raw = makeShareUrl(kind, key, domain);
      expect(parseShareUrl(raw, domain)).toEqual({ kind, id: key === undefined ? undefined : String(key) });
    }
  },
);

test.each(['https://other.example/s/post/2', 'https://links.example.com/post/1', 'https://links.example.com/s/post/0',
  'https://links.example.com/s/group/2/extra', 'outing://share/profile/42', 'outing://share/invite/2',
  'https://links.example.com/s/post/9007199254740992', 'outing://other/post/1', 'https://x@links.example.com/s/post/2'])(
  'ignores invalid or unrelated links', raw => expect(parseShareUrl(raw, host)).toBeNull(),
);

test('generates getouting links and keeps previously shared links usable', () => {
  expect(makeShareUrl('post', 42)).toBe('https://getouting.vercel.app/s/post/42');
  for (const name of ['getouting.vercel.app', 'outing-woad.vercel.app']) {
    expect(parseShareUrl('https://' + name + '/s/post/42')).toEqual({ kind: 'post', id: '42' });
  }
});
