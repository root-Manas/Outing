export const postPhotoFilters = ['Original', 'Vivid', 'Warm', 'Mono'] as const;
export type PostPhotoFilter = typeof postPhotoFilters[number];
export type PostArea = { latitude: number; longitude: number };

export function approximatePostArea(point: PostArea): PostArea | undefined {
  if (!Number.isFinite(point.latitude) || Math.abs(point.latitude) > 90 ||
      !Number.isFinite(point.longitude) || Math.abs(point.longitude) > 180) return;
  return { latitude: Math.round(point.latitude * 10) / 10, longitude: Math.round(point.longitude * 10) / 10 };
}

export function postAreaLabel(area: PostArea) {
  return `${Math.abs(area.latitude).toFixed(1)}°${area.latitude < 0 ? 'S' : 'N'}, ${Math.abs(area.longitude).toFixed(1)}°${area.longitude < 0 ? 'W' : 'E'}`;
}
