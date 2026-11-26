import jpeg from 'npm:jpeg-js@0.4.4';
import { sanitizePhoto,boundedBytes } from './photo.ts';

function image() {
  return Uint8Array.from(jpeg.encode({width:2,height:2,data:new Uint8Array(16).fill(190)},80).data);
}
function rejected(bytes: Uint8Array) {
  try { sanitizePhoto(bytes); } catch { return; }
  throw Error('Expected rejection');
}
Deno.test('accepts genuine baseline JPEGs and emits new pixel-only JPEG data',() => {
  const source = image();
  const metadata = Uint8Array.of(255,254,0,8,109,97,114,107,101,114);
  const tagged = Uint8Array.from([...source.slice(0,2),...metadata,...source.slice(2)]);
  const output = sanitizePhoto(tagged);
  const decoded = jpeg.decode(output);
  if (decoded.width !== 2 || decoded.height !== 2 || new TextDecoder().decode(output).includes('marker')) throw Error('Unexpected output');
});
Deno.test('rejects malformed files and excessive declared image dimensions',() => {
  const good = image();
  rejected(Uint8Array.from([1,2,3]));
  rejected(Uint8Array.from([...good,4,5]));
  rejected(good.slice(0,-4));
  const pos = good.findIndex((v,i) => v === 255 && good[i+1] === 192);
  good[pos+5] = 254;
  rejected(good);
});
Deno.test('bounds uploaded bytes independent of the request Content-Length',async () => {
  try { await boundedBytes(new Response(new Uint8Array(8 * 1024 * 1024 + 1))); }
  catch { return; }
  throw Error('Expected rejection');
});
