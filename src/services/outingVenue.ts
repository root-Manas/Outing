const pinPattern = /^(?:(.+?)\s+@\s+)?(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/;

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

export function venueError(input: string): string | null {
  const value = input.trim();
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
  const target = url ? url.searchParams.get('destination') || url.searchParams.get('query') || url.searchParams.get('q') || '' : value.trim();
  const pathPin = url?.pathname.match(/^\/maps\/(?:place|search)\/([^/]+)/)?.[1];
  let pin = target.match(pinPattern);
  if (!pin && pathPin) {
    try { pin = decodeURIComponent(pathPin.replace(/\+/g, ' ')).match(pinPattern); } catch {}
  }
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
    const place = url.pathname.match(/\/place\/([^/]+)/)?.[1];
    let label = url.searchParams.get('query') || url.searchParams.get('q') || 'Google Maps location';
    if (place) {
      try { label = decodeURIComponent(place.replace(/\+/g, ' ')); } catch {  }
    }
    return { label: pinPattern.test(label) ? 'Pinned location' : label, query: url.href };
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
        const response = await fetch(url.href, { method: 'HEAD', credentials: 'omit', signal: controller.signal });
        if (!response.url || !mapsLink(response.url)) return [];
        text = response.url;
      } finally { clearTimeout(timeout); }
    }
    const coordinates = venueCoordinates(text);
    const label = outingVenue(text).label;
    if (coordinates) return [{ label, ...coordinates }];
    if (label === 'Google Maps location' || label === 'Pinned location') return [];
    text = label;
  }
  const { NativeModules } = require('react-native') as typeof import('react-native');
  return NativeModules.OutingVenueSearch.search(text);
}
