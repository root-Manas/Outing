export function initials(name: string | null | undefined, fallback = ''): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return fallback;
  const mark = words.slice(0, 2).map(word => Array.from(word)[0] || '').join('').toUpperCase();
  return mark || fallback;
}

export function formatCommentTime(ts: number): string {
  if (!Number.isFinite(ts)) return '';
  const diff = Date.now() - ts;
  const mins = Math.max(1, Math.floor(diff / 60000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
