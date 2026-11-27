const images = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif']);
const videos = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp', 'video/x-m4v']);

// The private bucket also contains verification material. Only accept literal
// object keys from the same namespaces the old public read endpoint exposed.
export function isFeedMediaKey(key) {
  if (typeof key !== 'string' || key.length > 1024 || !/^(posts|avatars)\//.test(key)) return false;
  return key.split('/').every(segment => segment !== '.' && segment !== '..' && /^[a-zA-Z0-9._-]+$/.test(segment));
}

export function safeMediaType(value, folder) {
  const type = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  if (images.has(type) || (folder === 'posts' && videos.has(type))) return type;
  return null;
}

export function feedMediaUrl(origin, key) {
  if (!isFeedMediaKey(key) || !origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.port || url.search || url.hash) return null;
    url.searchParams.set('key', key);
    return url.href;
  } catch { return null; }
}

export const mediaSafetyHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Referrer-Policy': 'no-referrer',
};
