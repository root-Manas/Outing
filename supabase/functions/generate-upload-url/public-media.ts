import { isFeedMediaKey, safeMediaType, mediaSafetyHeaders } from './media-policy.mjs';

interface ObjectMetadata {
  ContentType?: string;
  ContentLength?: number;
  ContentRange?: string;
  ETag?: string;
  LastModified?: Date;
}

interface PublicMediaStore {
  head(key: string): Promise<ObjectMetadata>;
  get(key: string, range?: string, ifMatch?: string): Promise<ObjectMetadata & { body?: ReadableStream<Uint8Array> }>;
}

function storageStatus(error: unknown) {
  return (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
}

export async function readPublicMedia(req: Request, cors: HeadersInit, store: PublicMediaStore): Promise<Response> {
  const key = new URL(req.url).searchParams.get('key');
  const headers = new Headers(cors);
  const head = req.method === 'HEAD';
  function failure(status: number, message: string) {
    headers.set('Content-Type', 'application/json');
    headers.set('Cache-Control', 'no-store');
    return new Response(head ? null : JSON.stringify({ error: message }), { status, headers });
  }
  if (!key) return failure(400, 'Missing key');
  if (!isFeedMediaKey(key)) return failure(400, 'Unsupported media key');

  headers.set('Accept-Ranges', 'bytes');
  const requested = req.headers.get('range')?.trim();
  // R2 serves a single byte range. Unsupported units or multiple ranges get the complete representation.
  const match = requested?.match(/^bytes=(\d+-\d*|-\d+)$/i);
  const validator = req.headers.get('if-range');
  // Conservatively serve the whole object for dates and weak tags. A strong tag can be checked atomically at R2.
  const range = !head && match && (!validator || /^"[^"]*"$/.test(validator)) ? `bytes=${match[1]}` : undefined;
  try {
    let result: ObjectMetadata;
    let body: ReadableStream<Uint8Array> | null = null;
    if (head) {
      result = await store.head(key);
    } else {
      let object;
      try {
        object = await store.get(key, range, range && validator ? validator : undefined);
      } catch (error) {
        if (!range || !validator || storageStatus(error) !== 412) throw error;
        object = await store.get(key);
      }
      if (!object.body) return failure(404, 'Media not found');
      result = object;
      body = object.body;
    }
    const type = safeMediaType(result.ContentType, key.split('/')[0]);
    if (!type) {
      await body?.cancel();
      return failure(415, 'Unsupported media format');
    }
    for (const [name,value] of Object.entries(mediaSafetyHeaders)) headers.set(name,value);
    headers.set('Content-Type', type);
    headers.set('Cache-Control', 'public, max-age=86400');
    if (result.ContentLength !== undefined) headers.set('Content-Length', String(result.ContentLength));
    if (result.ETag) headers.set('ETag', result.ETag);
    if (result.LastModified) headers.set('Last-Modified', result.LastModified.toUTCString());
    if (!head && result.ContentRange) headers.set('Content-Range', result.ContentRange);
    return new Response(body, { status: headers.has('Content-Range') ? 206 : 200, headers });
  } catch (error) {
    const status = storageStatus(error);
    if (status === 404) return failure(404, 'Media not found');
    if (range && status === 416) {
      // S3-compatible errors do not consistently expose the complete length. Only failures incur a HEAD.
      const metadata = await store.head(key);
      if (metadata.ContentLength !== undefined) headers.set('Content-Range', `bytes */${metadata.ContentLength}`);
      return failure(416, 'Range not satisfiable');
    }
    throw error;
  }
}
