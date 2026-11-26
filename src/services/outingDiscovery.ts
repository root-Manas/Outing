import type { Outing } from '../store/appStore';

export function canBrowseOuting(outing: Outing, viewer: number, attendance?: string) {
  return outing.visibility === 'public' || outing.createdBy === viewer ||
    outing.invitedUserIds.includes(viewer) || attendance === 'confirmed';
}

export function outingLocationScore(city: string, venue: string, distanceM?: number, radiusKm = 10): number {
  if (distanceM !== undefined && Number.isFinite(distanceM) && distanceM >= 0) {
    const radius = Math.max(1, radiusKm) * 1000;
    // A pinned venue outside the selected radius should not get a city bonus.
    return Math.round(40 * Math.max(0, 1 - distanceM / (2 * radius)));
  }
  const words = (value: string) => value.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const cityWords = words(city);
  return cityWords && (' ' + words(venue) + ' ').includes(' ' + cityWords + ' ') ? 18 : 0;
}
