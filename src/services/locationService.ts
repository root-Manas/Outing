import { ensureLocationPermissionAndroid } from './permissionService';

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

async function reverseGeocode(latitude: number, longitude: number): Promise<string> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&zoom=10&addressdetails=1`;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error('Failed to resolve city from coordinates.');
  }

  const payload = await response.json();
  const address = payload?.address || {};
  return address.city || address.town || address.village || address.state_district || address.state || '';
}

export async function getResolvedCurrentLocation(): Promise<ResolvedLocation> {
  const permitted = await ensureLocationPermissionAndroid();
  if (!permitted) {
    throw new Error('Location permission denied.');
  }

  const position = await getCurrentPosition();
  const latitude = position.coords.latitude;
  const longitude = position.coords.longitude;
  try {
    const city = await reverseGeocode(latitude, longitude);
    return { latitude, longitude, city: city || '' };
  } catch {
    // Keep GPS coordinates even if city reverse lookup fails.
    return { latitude, longitude, city: '' };
  }
}
