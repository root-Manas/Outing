import { getMapboxToken } from './mapboxConfig.ts';

const pinPattern = /^(?:(.+?)\s+@\s+)?([+-]?\d{1,3}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)$/;

function mapsPathTarget(url: URL) {
  const path = url.pathname.split('/').filter(Boolean);
  const section = path.indexOf('maps');
  let encoded: string | undefined;
  if (section >= 0) {
    const kind = path[section + 1];
    if (kind === 'place' || kind === 'search') encoded = path[section + 2];
    if (kind === 'dir') {
      const stops = url.pathname.split('/maps/dir/')[1]?.split('/') ?? [];
      for (const stop of stops.slice(1)) {
        if (stop.startsWith('@') || stop.startsWith('data=')) break;
        if (stop) encoded = stop;
      }
    }
  }
  if (!encoded || encoded.startsWith('@') || encoded.startsWith('data=')) return '';
  try { return decodeURIComponent(encoded.replace(/\+/g, ' ')); } catch { return ''; }
}

function mapsTarget(url: URL) {
  return url.searchParams.get('destination') || url.searchParams.get('query') || url.searchParams.get('q') || mapsPathTarget(url);
}

function mapsLink(value: string): URL | undefined {
  if (!/^https:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    if (url.hostname === 'maps.app.goo.gl' && /^\/[\w-]+\/?$/.test(url.pathname)) return url;
    if (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps/')) return url;
    if (/^maps\.google\.(com|co\.in|co\.uk)$/.test(url.hostname)) return url;
    if (/^(www\.)?google\.(com|co\.in|co\.uk)$/.test(url.hostname) && /^\/maps(\/|$)/.test(url.pathname)) return url;
  } catch {  }
}

export function venueInputText(value: string) {
  const links = value.match(/https?:\/\/[^\s]+/gi);
  return links?.length === 1 && mapsLink(links[0]) ? links[0] : value;
}

export function venueError(input: string): string | null {
  const value = input.trim();
  if (pinPattern.test(value) && !venueCoordinates(value)) return 'Enter latitude from −90 to 90 and longitude from −180 to 180.';
  if (value.length < 2) return 'Enter an address or a Google Maps link.';
  if (/^(?:\w+:|www\.|maps\.)/i.test(value)) {
    return value.length <= 2048 && mapsLink(value) ? null : 'Paste a full Google Maps HTTPS link.';
  }
  return value.length <= 180 ? null : 'Keep the venue address under 181 characters.';
}

export function venueMapsUrl(value: string) {
  return mapsLink(value.trim())?.href ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(outingVenue(value).query)}`;
}

export function venueCoordinates(value: string) {
  const url = mapsLink(value.trim());
  const target = url ? mapsTarget(url).replace(/^loc:\s*/i, '') : value.trim();
  const pin = target.match(pinPattern);
  const place = url?.pathname.startsWith('/maps/place/')
    ? url.pathname.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?:!|\/|$)/) : null;
  const pair = pin ? pin.slice(2) : place?.slice(1);
  if (!pair) return undefined;
  const [latitude, longitude] = pair.map(Number);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : undefined;
}

export function outingVenue(value: string) {
  const url = mapsLink(value.trim());
  if (url) {
    const target = mapsTarget(url).replace(/^loc:\s*/i, '');
    const namedPlace = url.pathname.startsWith('/maps/place/') ? mapsPathTarget(url) : '';
    const label = pinPattern.test(target) ? namedPlace || target : target;
    return { label: pinPattern.test(label) ? 'Pinned location' : label || 'Google Maps location', query: url.href };
  }
  const match = value.trim().match(pinPattern);
  if (!match || Math.abs(Number(match[2])) > 90 || Math.abs(Number(match[3])) > 180) {
    return { label: value.trim(), query: value.trim() };
  }
  const pin = `${match[2]}, ${match[3]}`;
  return { label: match[1] || 'Pinned location', query: pin };
}

export function venueWithPin(value: string, latitude: number, longitude: number) {
  const match = value.trim().match(pinPattern);
  const label = (match ? match[1] || '' : mapsLink(value.trim()) ? outingVenue(value).label : value).trim();
  const pin = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  return label ? `${label.slice(0, 120 - pin.length - 3)} @ ${pin}` : pin;
}

export function confirmedVenue(value: string) {
  const pin = venueCoordinates(value);
  if (!pin) return undefined;
  if (!mapsLink(value.trim())) return value.trim();
  return venueWithPin(outingVenue(value).label, pin.latitude, pin.longitude);
}

export async function searchVenue(value: string): Promise<{ label: string; latitude: number; longitude: number }[]> {
  let text = value.trim();
  const url = mapsLink(text);
  if (url) {
    if (url.hostname === 'maps.app.goo.gl' || url.hostname === 'goo.gl') {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6500);
      try {
        const response = await fetch(url.href, { method: 'GET', credentials: 'omit', signal: controller.signal });
        const final = response.url && mapsLink(response.url);
        if (!final || final.hostname === 'maps.app.goo.gl' || final.hostname === 'goo.gl') return [];
        text = final.href;
      } finally { clearTimeout(timeout); }
    }
    const coordinates = venueCoordinates(text);
    const label = outingVenue(text).label;
    if (coordinates) return [{ label, ...coordinates }];
    if (label === 'Google Maps location' || label === 'Pinned location') return [];
    text = label;
  }
  const { NativeModules } = require('react-native') as typeof import('react-native');
  type Result = { label: string; latitude: number; longitude: number };
  const token = getMapboxToken();
  if (token && text.length >= 2) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      let proximityParam = '';
      try {
        const { useAppStore } = require('../../store/appStore.ts') as typeof import('../../store/appStore.ts');
        const profile = useAppStore.getState()?.profile;
        if (typeof profile?.longitude === 'number' && typeof profile?.latitude === 'number'
          && Number.isFinite(profile.longitude) && Number.isFinite(profile.latitude)) {
          proximityParam = `&proximity=${encodeURIComponent(`${profile.longitude},${profile.latitude}`)}`;
        }
      } catch {
      }
      const endpoint = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(text)}.json?limit=8&autocomplete=true&fuzzyMatch=true&types=poi,address,place,locality,neighborhood${proximityParam}&access_token=${encodeURIComponent(token)}`;
      const response = await fetch(endpoint, { signal: controller.signal });
      if (response.ok) {
        const json = await response.json();
        const features = Array.isArray(json?.features) ? json.features : [];
        const mapped = features
          .map((item: any) => {
            const center = Array.isArray(item?.center) ? item.center : [];
            const lng = Number(center[0]);
            const lat = Number(center[1]);
            const label = typeof item?.place_name === 'string' ? item.place_name.trim() : typeof item?.text === 'string' ? item.text.trim() : '';
            return label && Number.isFinite(lat) && Number.isFinite(lng) ? { label, latitude: lat, longitude: lng } : null;
          })
          .filter((item: Result | null): item is Result => !!item);
        if (mapped.length > 0) return mapped;
      }
    } catch {
    } finally {
      clearTimeout(timer);
    }
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let results: Result[];
  try {
    results = await Promise.race([
      NativeModules.OutingVenueSearch.search(text) as Promise<Result[]>,
      new Promise<Result[]>((_, reject) => { timeout = setTimeout(() => reject(new Error('Venue lookup timed out.')), 8000); }),
    ]);
  } finally { if (timeout !== undefined) clearTimeout(timeout); }
  return results.filter(point => typeof point.label === 'string' && !!point.label.trim()
    && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180);
}

export function savedVenue(value: string) {
  return confirmedVenue(value) ?? value.trim();
}
