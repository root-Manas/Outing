import { outingAccess } from './outingAccess';
import type { Outing, ParticipantStatus } from '../store/appStore';

export function canBrowseOuting(outing: Outing, userId: number, status?: ParticipantStatus, uid?: string | null, invited = false) {
  return outing.visibility === 'public' || outingAccess(outing, { userId, status, uid, invited, now: Date.now() }).kind !== 'private';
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

export function outingDistanceMeters(latitude: number | undefined, longitude: number | undefined, outing: Outing) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return undefined;
  const pin = outing.venuePoint;
  // Personal outings from the private account snapshot can carry an older named pin.
  const legacy = pin ? null : outing.location.match(/(?:^| @ )(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
  if (!pin && !legacy) return undefined;
  const lat = pin?.latitude ?? Number(legacy![1]);
  const lng = pin?.longitude ?? Number(legacy![2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  const rad = Math.PI / 180;
  const a = Math.sin((lat - latitude!) * rad / 2) ** 2 +
    Math.cos(latitude! * rad) * Math.cos(lat * rad) * Math.sin((lng - longitude!) * rad / 2) ** 2;
  return Math.round(12_742_000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a)))));
}
