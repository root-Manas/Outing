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
function getCurrentPosition(): Promise<GeoPosition> {
  return new Promise((resolve, reject) => {
    try {
      // Lazy-load to avoid app startup/runtime crashes when native module linkage is missing.
      const module = require('@react-native-community/geolocation');
      const Geolocation = module?.default ?? module;
      if (Geolocation?.getCurrentPosition) {
        Geolocation.getCurrentPosition(
          resolve,
          reject,
          {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 10000,
          },
        );
        return;
      }
    } catch {
      // fallback below
    }

    const fallback = (globalThis as any)?.navigator?.geolocation;
    if (fallback?.getCurrentPosition) {
      fallback.getCurrentPosition(
        resolve,
        reject,
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 10000,
        },
      );
      return;
    }

    reject(new Error('Geolocation module unavailable. Rebuild app after native dependency install.'));
  });
}

// ── Reverse Geocoding ───────────────────────────────
async function reverseGeocode(latitude: number, longitude: number): Promise<string> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&zoom=10&addressdetails=1`;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Outing-App/1.0 (https://outing.app)',
    },
  });

  if (!response.ok) {
    throw new Error('Failed to resolve city from coordinates.');
  }

  const payload = await response.json();
  const address = payload?.address || {};
  return address.city || address.town || address.village || address.state_district || address.state || '';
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
export async function getResolvedCurrentLocation(fallbackCity?: string): Promise<ResolvedLocation> {
  // Return cache if fresh
  const cached = getCachedLocation();
  if (cached) return cached;

  const position = await getCurrentPosition();
  const latitude = position.coords.latitude;
  const longitude = position.coords.longitude;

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
