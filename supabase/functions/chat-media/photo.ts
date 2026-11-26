import jpeg from 'npm:jpeg-js@0.4.4';

export const maxPhotoBytes = 8 * 1024 * 1024;
const maxPixels = 1600 * 1600;

// Inspect the baseline frame before allocating decoder buffers. Both native
// clients export baseline JPEGs with a maximum long edge of 1,600 pixels.
function checkFrame(bytes: Uint8Array) {
  const n = bytes.length;
  if (n < 12 || n > maxPhotoBytes || bytes[0] !== 255 || bytes[1] !== 216 ||
      bytes[n-2] !== 255 || bytes[n-1] !== 217) throw Error('Invalid JPEG');
  for (let pos = 2; pos + 4 <= n;) {
    if (bytes[pos++] !== 255) break;
    while (pos < n && bytes[pos] === 255) pos++;
    const marker = bytes[pos++];
    const length = bytes[pos] * 256 + bytes[pos + 1];
    if (length < 2 || pos + length > n || marker === 218 || marker === 217) break;
    if (marker === 192) {
      const height = bytes[pos + 3] * 256 + bytes[pos + 4];
      const width = bytes[pos + 5] * 256 + bytes[pos + 6];
      const components = bytes[pos + 7];
      if (bytes[pos + 2] !== 8 || !width || !height || Math.max(width,height) > 1600 ||
          width * height > maxPixels || ![1,3].includes(components) || length !== 8 + 3 * components) break;
      return;
    }
    pos += length;
  }
  throw Error('Unsupported image frame');
}

export function sanitizePhoto(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  checkFrame(bytes);
  const {width,height,data} = jpeg.decode(bytes,{useTArray:true, tolerantDecoding:false, maxResolutionInMP:2.56,maxMemoryUsageInMB:64});
  const result = jpeg.encode({width,height,data},85).data;
  if (result.length > maxPhotoBytes) throw Error('Image too large');
  return Uint8Array.from(result);
}

export async function boundedBytes(source: Request | Response) {
  if (!source.body || Number(source.headers.get('Content-Length')) > maxPhotoBytes) throw Error('Image too large');
  const reader = source.body.getReader();
  const chunks: Uint8Array[] = [];
  let count = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    count += value.byteLength;
    if (count > maxPhotoBytes) {
      await reader.cancel();
      throw Error('Image too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(count);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  return bytes;
}
