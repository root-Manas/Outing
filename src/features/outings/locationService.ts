import { Platform, PermissionsAndroid } from 'react-native';
import type { GeolocationResponse } from '@react-native-community/geolocation';
import { getMapboxToken } from './mapboxConfig.ts';
import {
  checkLocationPermissionSilent,
  requestLocationPermissionOS,
  PermissionCheckResult,
} from '../permissions/permissionService.ts';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface ResolvedLocation extends Coordinates {
  city: string;
}

let cachedLocation: ResolvedLocation | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000;

function getCachedLocation(): ResolvedLocation | null {
  if (cachedLocation && (Date.now() - cachedAt) < CACHE_TTL_MS) {
    return cachedLocation;
  }
  return null;
}

export function clearLocationCache(): void {
  cachedLocation = null;
  cachedAt = 0;
}

function readPosition(highAccuracy: boolean, timeout: number, maximumAge: number, silent = false): Promise<GeolocationResponse> {
  const { default: geolocation } = require('@react-native-community/geolocation') as typeof import('@react-native-community/geolocation');
  geolocation.setRNConfiguration({
    skipPermissionRequests: silent || Platform.OS === 'android',
    authorizationLevel: 'whenInUse',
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

function recentPrecisePoint(position: GeolocationResponse) {
  const { coords: { latitude, longitude, accuracy }, timestamp } = position;
  const age = Date.now() - timestamp;
  if (!Number.isFinite(age) || age < 0 || age >= HOME_FIX_MAX_AGE_MS
    || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100
    || !Number.isFinite(latitude) || Math.abs(latitude) > 90
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
  return { latitude, longitude, timestamp };
}

async function readPreciseFix(silent: boolean) {
  for (const highAccuracy of Platform.OS === 'android' ? [true, false] : [true]) {
    try {
      const position = await readPosition(highAccuracy, highAccuracy ? 6500 : 3000, 10_000, silent);
      if ('mocked' in position && position.mocked === true) return null;
      const point = recentPrecisePoint(position);
      if (point) return point;
    } catch (error) {
      if ((error as { code?: number }).code === 1) throw error;
    }
  }
  return null;
}

export async function readHomeLocationFix(): Promise<(Coordinates & { timestamp: number }) | null> {
  try {
    if (Platform.OS === 'android' && !await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)) return null;
    return await readPreciseFix(true);
  } catch {
    return null;
  }
}

export async function getCurrentCoordinates(): Promise<Coordinates> {
  if (Platform.OS === 'android' && !await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)) {
    throw new Error('Enable precise location for Outing in Settings, or search for the venue address.');
  }
  const fix = await readPreciseFix(false);
  if (!fix) throw new Error('Could not get a precise fix. Search for the address or paste a dropped pin.');
  return { latitude: fix.latitude, longitude: fix.longitude };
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

const placeCache = new Map<string, string>();

export async function reverseGeocodePlace(latitude: number, longitude: number): Promise<string> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
  const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  const hit = placeCache.get(key);
  if (hit) return hit;

  const mapboxToken = getMapboxToken();
  if (mapboxToken) {
    const mbController = new AbortController();
    const mbTimer = setTimeout(() => mbController.abort(), 3000);
    try {
      const mbUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(String(longitude))},${encodeURIComponent(String(latitude))}.json?limit=1&types=poi,address,neighborhood,locality,place&access_token=${encodeURIComponent(mapboxToken)}`;
      const mbRes = await fetch(mbUrl, { signal: mbController.signal });
      if (mbRes.ok) {
        const mbJson = await mbRes.json();
        const feat = Array.isArray(mbJson?.features) ? mbJson.features[0] : null;
        const mbLabel = (typeof feat?.text === 'string' && feat.text.trim())
          ? (typeof feat?.place_name === 'string' ? feat.place_name.split(',').slice(0, 2).join(',').trim() : feat.text.trim())
          : (typeof feat?.place_name === 'string' ? feat.place_name.trim() : '');
        if (mbLabel) {
          placeCache.set(key, mbLabel);
          return mbLabel;
        }
      }
    } catch {
    } finally {
      clearTimeout(mbTimer);
    }
  }

  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&zoom=16&addressdetails=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Outing-App/1.0 (https://outing.app)' },
    });
    if (!response.ok) return '';
    const json = await response.json();
    const address = json?.address || {};
    const primary =
      address.amenity ||
      address.leisure ||
      address.park ||
      address.tourism ||
      address.building ||
      address.road ||
      address.neighbourhood ||
      address.suburb ||
      address.quarter ||
      '';
    const city = address.city || address.town || address.village || address.state_district || address.state || '';
    const parts = [primary, city].filter((p: string, i: number, arr: string[]) => !!p && arr.indexOf(p) === i);
    const label = parts.join(', ') || (typeof json?.name === 'string' ? json.name : '') || '';
    if (label) placeCache.set(key, label);
    return label;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}


export async function getResolvedCurrentLocation(fallbackCity?: string, onCoordinates?: (fix: Coordinates) => void): Promise<ResolvedLocation> {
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
    city = fallbackCity || '';
  }

  const resolved: ResolvedLocation = { latitude, longitude, city: city || '' };
  cachedLocation = resolved;
  cachedAt = Date.now();
  return resolved;
}

export { checkLocationPermissionSilent, requestLocationPermissionOS };
export type { PermissionCheckResult };
