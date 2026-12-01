import { outingAccess } from './outingAccess.ts';
import { venueCoordinates } from './outingVenue.ts';
import type { Outing, ParticipantStatus } from '../../store/appStore.ts';

export function canBrowseOuting(outing: Outing, userId: number, status?: ParticipantStatus, uid?: string | null, invited = false) {
  return outing.visibility === 'public' || outingAccess(outing, { userId, status, uid, invited, now: Date.now() }).kind !== 'private';
}

export function outingLocationScore(city: string, venue: string, distanceM?: number, radiusKm = 10): number {
  if (distanceM !== undefined && Number.isFinite(distanceM) && distanceM >= 0) {
    const radius = Math.max(1, radiusKm) * 1000;
    return Math.round(40 * Math.max(0, 1 - distanceM / (2 * radius)));
  }
  const words = (value: string) => value.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const cityWords = words(city);
  return cityWords && (' ' + words(venue) + ' ').includes(' ' + cityWords + ' ') ? 18 : 0;
}

export function outingDistanceMeters(latitude: number | undefined, longitude: number | undefined, outing: Outing) {
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  const pin = venueCoordinates(outing.location) ?? outing.venuePoint;
  if (!pin) return undefined;
  const { latitude: lat, longitude: lng } = pin;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  const rad = Math.PI / 180;
  const a = Math.sin((lat - latitude) * rad / 2) ** 2 +
    Math.cos(latitude * rad) * Math.cos(lat * rad) * Math.sin((lng - longitude) * rad / 2) ** 2;
  return Math.round(12_742_000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a)))));
}

export function formatOutingDistance(meters?: number, fromSavedLocation = false) {
  if (meters === undefined || !Number.isFinite(meters) || meters < 0) return 'Distance unavailable';
  const suffix = fromSavedLocation ? 'from your saved location' : 'away';
  if (meters < 100) return `Less than 100 m ${suffix}`;
  const rounded = Math.round(meters / 100) * 100;
  return rounded < 1000 ? `${rounded} m ${suffix}` : `${rounded / 1000} km ${suffix}`;
}
