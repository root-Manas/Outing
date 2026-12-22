import type { UserRef } from '../store/appStore.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value?: string | null): value is string =>
  typeof value === 'string' && UUID_PATTERN.test(value.trim());

export function navigateToChatThread(navigation: any, userId: UserRef, draft?: string, displayName?: string) {
  const targetUid = typeof userId === 'string' ? userId.trim() : '';
  if (!navigation || !isUuid(targetUid)) return false;
  const params: Record<string, string> = { userUid: targetUid };
  if (draft) params.draft = draft;
  if (displayName) params.displayName = displayName;

  const target = typeof navigation.navigate === 'function' ? navigation : navigation.getParent?.();
  if (!target?.navigate) return false;
  target.navigate('ChatThread', params);
  return true;
}
