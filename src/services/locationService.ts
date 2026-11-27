import { Platform, PermissionsAndroid } from 'react-native';
import type { GeolocationResponse } from '@react-native-community/geolocation';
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
function readPosition(highAccuracy: boolean, timeout: number, maximumAge: number, silent = false): Promise<GeolocationResponse> {
  const { default: geolocation } = require('@react-native-community/geolocation') as typeof import('@react-native-community/geolocation');
  geolocation.setRNConfiguration({
    skipPermissionRequests: silent || Platform.OS === 'android',
    enableBackgroundLocationUpdates: false,
    locationProvider: 'android',
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Location timed out. Check that device location is switched on, then retry.')), timeout + 500);
    geolocation.getCurrentPosition(
      position => { clearTimeout(timer); resolve(position); },
      error => { clearTimeout(timer); reject(error); },
      { enableHighAccuracy: highAccuracy, timeout, maximumAge },
    );
  });
}

async function getCurrentPosition(): Promise<GeolocationResponse> {
  const precise = Platform.OS !== 'android'
    || await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  try { return await readPosition(false, 2500, 120_000); }
  catch (error) {
    if (!precise || (error as { code?: number }).code === 1) throw error;
    return readPosition(true, 6500, 60_000);
  }
}

export const HOME_FIX_MAX_AGE_MS = 60_000;

export async function readHomeLocationFix(): Promise<(Coordinates & { timestamp: number }) | null> {
  try {
    if (Platform.OS === 'android' && !await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)) return null;
    const position = await readPosition(true, 12_000, 10_000, true);
    if ('mocked' in position && position.mocked === true) return null;
    const { coords: { latitude, longitude, accuracy }, timestamp } = position;
    const age = Date.now() - timestamp;
    if (!Number.isFinite(age) || age < 0 || age >= HOME_FIX_MAX_AGE_MS
      || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100
      || !Number.isFinite(latitude) || Math.abs(latitude) > 90
      || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
    return { latitude, longitude, timestamp };
  } catch {
    return null;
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
