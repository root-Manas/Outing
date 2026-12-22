import { MAPBOX_ACCESS_TOKEN } from '@env';

export function getMapboxToken(): string {
  return typeof MAPBOX_ACCESS_TOKEN === 'string' && MAPBOX_ACCESS_TOKEN.trim().startsWith('pk.')
    ? MAPBOX_ACCESS_TOKEN.trim()
    : '';
}

export function mapTileUrl(zoom: number, tx: number, ty: number, isDark = false): string {
  const token = getMapboxToken();
  if (token) {
    const styleId = isDark ? 'navigation-night-v1' : 'streets-v12';
    return `https://api.mapbox.com/styles/v1/mapbox/${styleId}/tiles/256/${zoom}/${tx}/${ty}@2x?access_token=${encodeURIComponent(token)}`;
  }
  return `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`;
}
