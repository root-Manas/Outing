export function notificationId(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return String(value);
  }
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)) return null;
  return value.length < 19 || value <= '9223372036854775807' ? value : null;
}

export function remoteInboxId(value: number | string) {
  return typeof value === 'number' ? (value < 0 ? notificationId(-value) : null) : notificationId(value);
}

