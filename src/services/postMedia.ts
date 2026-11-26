export const postPhotoFilters = ['Original', 'Vivid', 'Warm', 'Mono'] as const;
export type PostPhotoFilter = (typeof postPhotoFilters)[number];
export type PostArea = { latitude: number; longitude: number; label?: string };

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
