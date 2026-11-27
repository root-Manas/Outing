import { isFeedMediaKey, safeMediaType, mediaSafetyHeaders } from '../../../supabase/functions/generate-upload-url/media-policy.mjs';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, If-Range, If-None-Match',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified, X-Outing-Cache',
  ...mediaSafetyHeaders,
};
function empty(status, other = {}) {
  return new Response(null, {status, headers:{...cors, 'Cache-Control':'no-store', ...other}});
}

function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value || '');
  if (!match || (!match[1] && !match[2])) return null;
  const first = Number(match[1]);
  const last = Number(match[2]);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return false;
  const offset = match[1] ? first : Math.max(0, size - last);
  const end = match[1] && match[2] ? Math.min(size - 1, last) : size - 1;
  return offset >= size || end < offset ? false : {offset, length: end-offset+1};
}

export async function serveMedia(req, env, ctx, cache) {
  const url = new URL(req.url);
  if (url.pathname === '/area') {
    if (req.method !== 'GET') return empty(405, {Allow:'GET'});
    // Derived at the edge. Never put a visitor's location in the media cache.
    const city = req.cf?.city;
    return Response.json({city: typeof city === 'string' ? city.slice(0, 100) : null},
      {headers: {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'}});
  }
  if (url.pathname !== '/') return empty(404);
  if (req.method === 'OPTIONS') return empty(204);
  if (req.method !== 'GET' && req.method !== 'HEAD') return empty(405, {Allow:'GET, HEAD, OPTIONS'});
  const key = url.searchParams.get('key');
  if (!isFeedMediaKey(key)) return empty(404);
  // Vary only on the canonical object and normalized byte range. Never copy
  // client headers, query parameters or R2-provided security headers into cache.
  url.search = '';
  url.searchParams.set('key',key);
  const fullKey = new Request(url);
  const rangeValue = req.method === 'GET' ? req.headers.get('range')?.trim() : null;
  const tag = req.headers.get('if-range');
  const lookup = rangeValue && !tag && /^bytes=(?:\d+-\d*|-\d+)$/i.test(rangeValue)
    ? new Request(fullKey,{headers:{Range:rangeValue}}) : fullKey;
  const cached = await cache.match(lookup).catch(() => undefined);
  const cacheHandlesRange = !lookup.headers.has('range') || cached?.status === 206 || cached?.status === 416;
  if (cached && cacheHandlesRange && (!rangeValue || !tag || tag !== cached.headers.get('etag'))) {
    if (req.headers.get('if-none-match') === cached.headers.get('etag')) return empty(304, {ETag:cached.headers.get('etag')});
    const hit = new Response(req.method === 'HEAD' ? null : cached.body, cached);
    hit.headers.set('X-Outing-Cache','HIT');
    return hit;
  }
  // An unconditional GET already returns both the object and its metadata.
  const fullRead = req.method === 'GET' && !rangeValue && !req.headers.has('if-none-match');
  const meta = fullRead ? await env.MEDIA.get(key) : await env.MEDIA.head(key);
  if (!meta) return empty(404);
  const type = safeMediaType(meta.httpMetadata?.contentType, key.split('/')[0]);
  if (!type) {
    if (fullRead) await meta.body.cancel();
    return empty(415);
  }
  const headers = new Headers({...cors,
    'X-Outing-Cache':'MISS', 'Content-Type':type, 'Content-Length':String(meta.size), 'Accept-Ranges':'bytes',
    'Cache-Control':'public, max-age=300', ETag:meta.httpEtag, 'Last-Modified':meta.uploaded.toUTCString(),
  });
  if (req.headers.get('if-none-match') === meta.httpEtag) return new Response(null,{status:304,headers});
  if (req.method === 'HEAD') return new Response(null,{headers});
  const range = !tag || tag === meta.httpEtag ? parseRange(rangeValue,meta.size) : null;
  if (range === false) return empty(416,{'Content-Range':'bytes */'+meta.size});
  let segmentKey;
  if (range) {
    headers.set('Content-Length',String(range.length));
    headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${meta.size}`);
    if (range.length !== meta.size) {
      url.searchParams.set('range',range.offset+'-'+range.length);
      url.searchParams.set('v',meta.etag);
      segmentKey = new Request(url);
      const segment = await cache.match(segmentKey).catch(() => undefined);
      if (segment) {
        headers.set('X-Outing-Cache','HIT');
        return new Response(segment.body,{status:206,headers});
      }
    }
  }
  const object = fullRead ? meta : await env.MEDIA.get(key,{onlyIf:{etagMatches:meta.etag}, ...(range ? {range} : {})});
  if (!object) return empty(404);
  if (!object.body) return empty(503,{'Retry-After':'1'});
  const response = new Response(object.body,{status:range ? 206 : 200,headers});
  // Cache API accepts only complete 200 representations. Bound cloned streams
  // so slow recipients cannot accumulate a whole large video in Worker memory.
  if ((range?.length ?? meta.size) <= 4*1024*1024) {
    const storedHeaders = new Headers(headers);
    storedHeaders.delete('Content-Range');
    const entry = new Response(response.clone().body,{headers:storedHeaders});
    ctx.waitUntil(cache.put(segmentKey || fullKey,entry).catch(() => {}));
  }
  return response;
}

export default {
  async fetch(req, env, ctx) {
    try { return await serveMedia(req,env,ctx,caches.default); }
    catch { return empty(503,{'Retry-After':'1'}); }
  },
};
