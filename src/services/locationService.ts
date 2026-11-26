import { Platform, PermissionsAndroid } from 'react-native';
import {
  checkLocationPermissionSilent,
  requestLocationPermissionOS,
  PermissionCheckResult,
} from './permissionService';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface ResolvedLocation extends Coordinates {
  city: string;
}

interface GeoPosition {
  coords: {
    latitude: number;
    longitude: number;
  };
}

// ── Location cache ──────────────────────────────────
let cachedLocation: ResolvedLocation | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Returns the cached location if it's still fresh, or null.
 */
export function getCachedLocation(): ResolvedLocation | null {
  if (cachedLocation && (Date.now() - cachedAt) < CACHE_TTL_MS) {
    return cachedLocation;
  }
  return null;
}

/**
 * Clears the location cache (useful after logout or profile reset).
 */
export function clearLocationCache(): void {
  cachedLocation = null;
  cachedAt = 0;
}

// ── GPS ─────────────────────────────────────────────
async function getCurrentPosition(): Promise<GeoPosition> {
  const { default: geolocation } = require('@react-native-community/geolocation') as typeof import('@react-native-community/geolocation');
  const precise = Platform.OS !== 'android'
    || await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  if (Platform.OS === 'android') {
    // The permission gate already handled fine/coarse permission.
    geolocation.setRNConfiguration({ skipPermissionRequests: true, locationProvider: 'android' });
  }
  const read = (highAccuracy: boolean) => new Promise<GeoPosition>((resolve, reject) => {
    const timeout = highAccuracy ? 6500 : 2500;
    const timer = setTimeout(() => reject(new Error('Location timed out. Check that device location is switched on, then retry.')), timeout + 500);
    geolocation.getCurrentPosition(
      position => { clearTimeout(timer); resolve(position); },
      error => { clearTimeout(timer); reject(error); },
      { enableHighAccuracy: highAccuracy, timeout, maximumAge: highAccuracy ? 60_000 : 120_000 },
    );
  });
  try { return await read(false); }
  catch (error) {
    if (!precise || (error as { code?: number }).code === 1) throw error;
    return read(true);
  }
}

export async function getCurrentCoordinates(): Promise<Coordinates> {
  const { coords } = await getCurrentPosition();
  return { latitude: coords.latitude, longitude: coords.longitude };
}

async function reverseGeocode(latitude: number, longitude: number): Promise<string> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&zoom=10&addressdetails=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Outing-App/1.0 (https://outing.app)' },
    });
    if (!response.ok) throw new Error('Failed to resolve city from coordinates.');
    const { address = {} } = await response.json();
    return address.city || address.town || address.village || address.state_district || address.state || '';
  } finally {
    clearTimeout(timer);
  }
}

// ── Public API ──────────────────────────────────────

/**
 * Gets the current location using GPS + reverse geocoding.
 * Uses a 10-minute cache to avoid redundant GPS/network calls.
 * Falls back to `fallbackCity` from the profile if reverse-geocode fails.
 *
 * IMPORTANT: This function assumes the OS permission is already granted.
 * The PermissionGate UI flow should be handled before calling this.
 */
export async function getResolvedCurrentLocation(fallbackCity?: string, onCoordinates?: (fix: Coordinates) => void): Promise<ResolvedLocation> {
  // Return cache if fresh
  const cached = getCachedLocation();
  if (cached) {
    onCoordinates?.(cached);
    return cached;
  }

  const position = await getCurrentPosition();
  const latitude = position.coords.latitude;
  const longitude = position.coords.longitude;
  onCoordinates?.({ latitude, longitude });

  let city = '';
  try {
    city = await reverseGeocode(latitude, longitude);
  } catch {
    // Use the profile's saved city as fallback
    city = fallbackCity || '';
  }

  const resolved: ResolvedLocation = { latitude, longitude, city: city || '' };
  cachedLocation = resolved;
  cachedAt = Date.now();
  return resolved;
}

/**
 * Checks the OS location permission silently without any UI.
 * Re-exported for convenient use alongside the location service.
 */
export { checkLocationPermissionSilent, requestLocationPermissionOS };
export type { PermissionCheckResult };
