const photoFilterMatrices = {
  Original: [1,0,0,0, 0,1,0,0, 0,0,1,0],
  Vivid: [1.43,-.39,-.04,0, -.12,1.16,-.04,0, -.12,-.39,1.51,0],
  Warm: [1.1,0,0,0, 0,1.02,0,0, 0,0,.87,0],
  Glacier: [.89,0,0,0, 0,1.02,0,3, 0,0,1.12,6],
  Matte: [.79,.03,.03,20, .03,.78,.03,18, .04,.04,.77,23],
  Amber: [.99,.12,0,5, .05,.94,0,2, .05,.08,.73,4],
  Chrome: [1.25,-.06,-.05,-14, -.04,1.18,-.04,-11, -.05,-.06,1.24,-14],
  Sepia: [.393,.769,.189,0, .349,.686,.168,0, .272,.534,.131,0],
  Mono: [.213,.715,.072,0, .213,.715,.072,0, .213,.715,.072,0],
  Dusk: [1.08,0,0,8, 0,.95,.04,4, .06,0,1.12,10],
  Crisp: [1.18,-.04,-.04,-6, -.04,1.18,-.04,-6, -.04,-.04,1.22,-6],
  Film: [1.04,.05,.02,10, .02,.98,.02,8, .04,.06,.88,12],
  Noir: [.3,.59,.11,-12, .3,.59,.11,-12, .3,.59,.11,-12],
} as const;
export type VideoPlaybackConfig = {
  mutedByDefault?: boolean;
  startPaused?: boolean;
  showCoverPreview?: boolean;
};
export const postPhotoFilters = Object.keys(photoFilterMatrices) as (keyof typeof photoFilterMatrices)[];
export function photoFilterMatrix(filter: keyof typeof photoFilterMatrices) {
  return photoFilterMatrices[filter];
}
export type PostPhotoFilter = (typeof postPhotoFilters)[number];
export type PostArea = { latitude: number; longitude: number; label?: string };

export function readPostPoint(value: unknown): PostArea | undefined {
  if (value && typeof value === 'object' && 'type' in value && value.type === 'Point'
    && 'coordinates' in value && Array.isArray(value.coordinates)) {
    const [longitude, latitude] = value.coordinates;
    return approximatePostArea({ latitude, longitude });
  }
  if (typeof value !== 'string' || !/^(?:[a-f0-9]{42}|[a-f0-9]{50})$/i.test(value)) return;
  const bytes = Uint8Array.from(value.match(/../g)!, byte => parseInt(byte, 16));
  if (bytes[0] > 1) return;
  const data = new DataView(bytes.buffer);
  const little = bytes[0] === 1;
  const type = data.getUint32(1, little);
  if (type !== 1 && type !== 0x20000001) return;
  const offset = type === 1 ? 5 : 9;
  if (bytes.length !== offset + 16 || (offset === 9 && data.getUint32(5, little) !== 4326)) return;
  return approximatePostArea({ longitude: data.getFloat64(offset, little), latitude: data.getFloat64(offset + 8, little) });
}

export function approximatePostArea(point: PostArea): PostArea | undefined {
  if (
    !Number.isFinite(point.latitude) ||
    Math.abs(point.latitude) > 90 ||
    !Number.isFinite(point.longitude) ||
    Math.abs(point.longitude) > 180
  )
    return;
  const label = typeof point.label === 'string' ? point.label.trim().slice(0, 100) : '';
  return {
    latitude: Math.round(point.latitude * 10) / 10,
    longitude: Math.round(point.longitude * 10) / 10,
    ...(label ? { label: readablePostPlace(label) } : {}),
  };
}

export function postAreaLabel(area: PostArea) {
  return readablePostPlace(area.label) || 'Nearby area';
}

export function readablePostPlace(value?: string) {
  const label = value?.trim() ?? '';
  return /^[-+]?\d+(?:\.\d+)?\s*°?\s*[NS]?\s*,\s*[-+]?\d+(?:\.\d+)?\s*°?\s*[EW]?$/i.test(label)
    ? 'Nearby area'
    : label;
}

export type CropShape = 'Original' | 'Square' | 'Portrait' | 'Wide';
export type CropRegion = { x: number; y: number; width: number; height: number };
export const entirePhoto: CropRegion = { x: 0, y: 0, width: 1, height: 1 };
export function cropRegion(
  aspect: number,
  shape: CropShape,
  zoom: number,
  cx: number,
  cy: number,
): CropRegion {
  const target =
    shape === 'Original' ? aspect : shape === 'Square' ? 1 : shape === 'Portrait' ? 4 / 5 : 16 / 9;
  const width = Math.min(1, target / aspect) / Math.max(1, zoom);
  const height = Math.min(1, aspect / target) / Math.max(1, zoom);
  return {
    x: Math.max(0, Math.min(1 - width, cx - width / 2)),
    y: Math.max(0, Math.min(1 - height, cy - height / 2)),
    width,
    height,
  };
}
