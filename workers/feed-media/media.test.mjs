import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serveMedia} from './src/index.mjs';
import {feedMediaUrl} from '../../supabase/functions/generate-upload-url/media-policy.mjs';

const key = 'posts/person/123-video.mp4';
const host = 'https://example.test';
function fixture(type = 'video/mp4') {
  const entries = new Map();
  const calls = [];
  const body = '0123456789';
  const meta = {size:body.length, etag:'a', httpEtag:'"a"', uploaded:new Date(0), httpMetadata:{contentType:type}};
  const bucket = {
    async head(k) {calls.push('head'); return k === key ? meta : null;},
    async get(k,{range,onlyIf} = {}) {
      calls.push('get');
      if (k !== key) return null;
      if (onlyIf) assert.equal(onlyIf.etagMatches,meta.etag);
      return {...meta, body:new Response(range ? body.slice(range.offset,range.offset+range.length) : body).body};
    },
  };
  const cache = {
    async match(req) {return entries.get(req.url)?.clone();},
    async put(req,res) {assert.equal(res.status,200); entries.set(req.url,res);},
  };
  const ctx = {waitUntil() {}};
  const fetch = (headers={}, method='GET', k=key) => serveMedia(
    new Request(host+'/?key='+encodeURIComponent(k),{headers,method}),{MEDIA:bucket},ctx,cache);
  return {fetch, calls, cache, entries};
}

test('stream and cache a complete object, including HEAD and conditional reads', async () => {
  const {fetch, calls} = fixture();
  const res = await fetch();
  assert.equal(await res.text(),'0123456789');
  assert.equal(res.headers.get('x-outing-cache'),'MISS');
  const head = await fetch({},'HEAD');
  assert.equal(head.body,null);
  assert.equal(head.headers.get('x-outing-cache'),'HIT');
  assert.equal(head.headers.get('content-length'),'10');
  assert.equal((await fetch({'if-none-match':'"a"'})).status,304);
  assert.deepEqual(calls,['get']);
});

test('ranges use bounded byte segments and isolate the full cache entry',async()=>{
  const {fetch,calls} = fixture();
  const a = await fetch({Range:'bytes=-3'});
  assert.equal(a.status,206);
  assert.equal(a.headers.get('content-range'),'bytes 7-9/10');
  assert.equal(await a.text(),'789');
  const b = await fetch({Range:'bytes=7-'});
  assert.equal(b.headers.get('x-outing-cache'),'HIT');
  assert.equal(await b.text(),'789');
  assert.equal(calls.filter(c=>c==='get').length,1);
  assert.equal((await fetch({Range:'bytes=10-'})).status,416);
  const full = await fetch({Range:'bytes=7-','if-range':'"old"'});
  assert.equal(full.status,200);
  assert.equal(await full.text(),'0123456789');
  const part = await fetch({Range:'bytes=0-1','if-range':'"a"'});
  assert.equal(part.status,206);
  assert.equal(await part.text(),'01');
  assert.equal(await (await fetch({Range:'bytes=7-9,1-3'})).text(),'0123456789');
});

test('deny private keys and unsafe types before streaming', async()=>{
  const {fetch,calls} = fixture('image/svg+xml');
  for(const k of ['verification/a','stories/a','chat/a','posts/../verification/a','avatars/%2F','posts//a']) {
    assert.equal((await fetch({},'GET',k)).status,404);
    assert.equal(feedMediaUrl(host,k),null);
  }
  assert.deepEqual(calls,[]);
  assert.equal((await fetch()).status,415);
  assert.deepEqual(calls,['get']);
  assert.equal((await fixture('text/html').fetch()).status,415);
  const photo=await fixture('image/jpeg').fetch();
  assert.equal(photo.headers.get('x-content-type-options'),'nosniff');
  assert.match(photo.headers.get('content-security-policy'),/sandbox/);
  assert.equal((await fetch({},'POST')).status,405);
  assert.equal((await fetch({},'GET','posts/does-not-exist')).status,404);
  assert.equal(feedMediaUrl('http://example.test',key),null);
  assert.equal(feedMediaUrl(host,key),host+'/?key=posts%2Fperson%2F123-video.mp4');
});

test('stream from R2 even when the cache API is unavailable', async()=>{
  const {fetch,cache}=fixture();
  cache.match=async()=>{throw Error('unavailable')};
  cache.put=async()=>{throw Error('unavailable')};
  assert.equal(await (await fetch()).text(),'0123456789');
});

test('cold HEAD and unchanged conditional requests read only metadata', async () => {
  const {fetch,calls} = fixture();
  assert.equal((await fetch({},'HEAD')).status,200);
  assert.equal((await fetch({'If-None-Match':'"a"'})).status,304);
  assert.deepEqual(calls,['head','head']);
});

test('approximate area is per-request and never shared through the media cache', async () => {
  for (const city of ['Pune', 'Mumbai', null]) {
    const req = new Request(host+'/area');
    Object.defineProperty(req, 'cf', {value: {city}});
    const res = await serveMedia(req, {}, {}, undefined);
    assert.deepEqual(await res.json(), {city});
    assert.equal(res.headers.has('access-control-allow-origin'), false);
    assert.match(res.headers.get('cache-control'), /no-store/);
  }
});
