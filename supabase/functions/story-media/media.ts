type RangeReader = (start: number, length: number) => Promise<Uint8Array>;
const tag = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

export async function inspectStoryMedia(size: number, read: RangeReader) {
  if (size < 12 || size > 45 * 1024 * 1024) throw new Error('Choose a file up to 45 MB.');
  const first = await read(0, Math.min(32, size));
  if ((first[0] === 255 && first[1] === 216 && first[2] === 255) ||
      [137,80,78,71,13,10,26,10].every((b,i) => first[i] === b)) {
    if (size > 8 * 1024 * 1024) throw new Error('Choose a photo up to 8 MB.');
    return { kind: 'photo', duration: null };
  }
  if (tag(first, 4) !== 'ftyp') throw new Error('Choose a JPEG, PNG, MP4 or MOV.');
  let end = size;
  let insideMovie = false;
  for (let pos = 0, i = 0; pos + 8 <= end && i < 32; i++) {
    const data = pos === 0 ? first : await read(pos, Math.min(48, end - pos));
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const type = tag(data, 4);
    const compact = view.getUint32(0);
    const header = compact === 1 ? 16 : 8;
    const length = compact === 1 ? Number(view.getBigUint64(8)) : compact || end - pos;
    if (!Number.isSafeInteger(length) || length < header || length > end - pos) break;
    if (!insideMovie && type === 'moov') {
      end = pos + length;
      pos += header;
      insideMovie = true;
      continue;
    }
    if (insideMovie && type === 'mvhd') {
      const version = data[header];
      if (version !== 0 && version !== 1) break;
      const scaleAt = header + (version === 1 ? 20 : 12);
      if (length < scaleAt + (version === 1 ? 12 : 8)) break;
      const ticks = version === 1 ? Number(view.getBigUint64(scaleAt + 4)) : view.getUint32(scaleAt + 4);
      const duration = ticks / view.getUint32(scaleAt);
      if (!(duration > 0 && duration <= 120)) throw new Error('Choose a video up to 2 minutes.');
      return { kind: 'video', duration };
    }
    pos += length;
  }
  throw new Error('Could not verify this video. Choose a different clip.');
}
