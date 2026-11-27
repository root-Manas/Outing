import { readPublicMedia } from './public-media.ts';

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`Expected ${String(expected)}; received ${String(actual)}`);
}
const site = 'https://example.test/media?key=posts/fixture/movie.mp4';
const cors = { 'Access-Control-Allow-Origin': 'https://app.test', Vary: 'Origin' };
function fixture() {
  const calls: string[] = [];
  const metadata = { ContentType: 'video/mp4', ContentLength: 10, ETag: '"abc"', LastModified: new Date('2026-01-01T00:00:00Z') };
  const store = {
    head: async (_key: string) => { calls.push('HEAD'); return metadata; },
    get: async (_key: string, range?: string, ifMatch?: string) => {
      calls.push([range ?? 'GET', ifMatch].filter(Boolean).join(' '));
      if (ifMatch && ifMatch !== metadata.ETag) throw { $metadata: { httpStatusCode: 412 } };
      if (range === 'bytes=22-') throw { $metadata: { httpStatusCode: 416 } };
      const ranged = range !== undefined;
      const payload = ranged ? '789' : '0123456789';
      return { ...metadata, ContentLength: payload.length, ContentRange: ranged ? 'bytes 7-9/10' : undefined, body: new Response(payload).body! };
    },
  };
  return { calls, store };
}

Deno.test('single closed, open and suffix ranges stream only the selected bytes with 206 metadata', async () => {
  for (const range of ['bytes=7-9', 'bytes=7-', 'bytes=-3']) {
    const { store, calls } = fixture();
    const result = await readPublicMedia(new Request(site, { headers: { Range: range } }), cors, store);
    equal(result.status, 206);
    equal(result.headers.get('accept-ranges'), 'bytes');
    equal(result.headers.get('content-range'), 'bytes 7-9/10');
    equal(result.headers.get('content-length'), '3');
    equal(result.headers.get('content-type'), 'video/mp4');
    equal(result.headers.get('cache-control'), 'public, max-age=86400');
    equal(result.headers.get('etag'), '"abc"');
    equal(result.headers.get('vary'), 'Origin');
    equal(await result.text(), '789');
    equal(calls.join(), range);
  }
});

Deno.test('HEAD ignores Range and returns metadata without fetching a body', async () => {
  const { store, calls } = fixture();
  const res = await readPublicMedia(new Request(site, { method: 'HEAD', headers: { Range: 'bytes=7-' } }), cors, store);
  equal(calls.join(), 'HEAD');
  equal(res.status, 200);
  equal(res.body, null);
  equal(res.headers.get('content-length'), '10');
  equal(res.headers.get('content-range'), null);
  equal(res.headers.get('last-modified'), 'Thu, 01 Jan 2026 00:00:00 GMT');
});

Deno.test('full GET and unsupported or multiple ranges return the complete object', async () => {
  for (const range of ['', 'bytes=-', 'bytes=1-4,6-9', 'items=1-2']) {
    const { calls, store } = fixture();
    const res = await readPublicMedia(new Request(site, { headers: { Range: range } }), cors, store);
    equal(res.status, 200);
    equal(await res.text(), '0123456789');
    equal(calls.join(), 'GET');
  }
});

Deno.test('unsatisfiable range reports the complete length without downloading the object', async () => {
  const { calls, store } = fixture();
  const res = await readPublicMedia(new Request(site, { headers: { Range: 'bytes=22-' } }), cors, store);
  equal(res.status, 416);
  equal(res.headers.get('content-range'), 'bytes */10');
  equal(calls.join(), 'bytes=22-,HEAD');
});

Deno.test('If-Range serves a partial body only for a matching strong validator', async () => {
  for (const [tag, status, callsExpected] of [
    ['"abc"', 206, 'bytes=7- "abc"'], ['"old"', 200, 'bytes=7- "old",GET'], ['W/"abc"', 200, 'GET'],
  ] as const) {
    const { calls, store } = fixture();
    const res = await readPublicMedia(new Request(site, { headers: { Range: 'bytes=7-', 'If-Range': tag } }), cors, store);
    equal(res.status, status);
    equal(calls.join(), callsExpected);
  }
});

Deno.test('private prefixes do not reach storage and missing public objects return 404', async () => {
  const { calls, store } = fixture();
  for (const method of ['GET', 'HEAD']) {
    const res = await readPublicMedia(new Request(site.replace('posts/', 'verification/'), { method, headers: { Range: 'bytes=0-' } }), cors, store);
    equal(res.status, 400);
    if (method === 'HEAD') equal(res.body, null);
  }
  equal(calls.length, 0);
  const res = await readPublicMedia(new Request(site), cors, {
    ...store, get: async () => { throw { $metadata: { httpStatusCode: 404 } }; },
  });
  equal(res.status, 404);
});
