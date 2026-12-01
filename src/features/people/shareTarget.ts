import config from '../../../share-config.json';

export type ShareKind = 'post' | 'outing' | 'group' | 'profile' | 'invite';
export type ShareTarget = { kind: ShareKind; id?: string };

function allowedId(kind: string, id: string | undefined) {
  if (kind === 'invite') return id === undefined;
  if (!id) return false;
  if (kind === 'profile') return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
  return ['post', 'outing', 'group'].includes(kind) && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id));
}

export function parseShareUrl(raw: string, host = config.host): ShareTarget | null {
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.port) return null;
    const custom = url.protocol === 'outing:' && url.hostname === 'share';
    const trustedHost = url.hostname === host || (host === config.host && url.hostname === config.legacyHost);
    if (!custom && (!host || url.protocol !== 'https:' || !trustedHost)) return null;
    const parts = url.pathname.split('/');
    if (!custom && parts.splice(1, 1)[0] !== 's') return null;
    const [, kind, id] = parts;
    return parts.length <= 3 && allowedId(kind, id) ? { kind: kind as ShareKind, id } : null;
  } catch {
    return null;
  }
}

export function makeShareUrl(kind: ShareKind, id?: string | number, host = config.host) {
  const key = id === undefined ? undefined : String(id);
  if (!allowedId(kind, key)) throw new Error('This item is unavailable for sharing.');
  const base = host ? `https://${host}/s` : 'outing://share';
  return `${base}/${kind}${key ? '/' + key : ''}`;
}
