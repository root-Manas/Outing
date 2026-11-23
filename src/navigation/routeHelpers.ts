import { UserRef } from '../store/appStore';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value?: string | null): value is string =>
  typeof value === 'string' && UUID_PATTERN.test(value.trim());

export function navigateToChatThread(navigation: any, userId: UserRef) {
  const targetUid = typeof userId === 'string' ? userId.trim() : '';
  if (!navigation || !isUuid(targetUid)) return false;
  const params = { userUid: targetUid };

  // From stack screens, route into tab-navigator chat tab.
  if (typeof navigation.navigate === 'function') {
    navigation.navigate('Main', { screen: 'ChatTab', params });
    return true;
  }

  // Fallback for nested navigation objects.
  const parent = navigation?.getParent?.();
  if (parent && typeof parent.navigate === 'function') {
    parent.navigate('Main', { screen: 'ChatTab', params });
    return true;
  }

  return false;
}
