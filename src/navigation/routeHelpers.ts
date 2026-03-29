import { UserRef } from '../store/appStore';

export function navigateToChatThread(navigation: any, userId: UserRef) {
  if (!navigation || (typeof userId !== 'number' && typeof userId !== 'string')) return;

  // From stack screens, route into tab-navigator chat tab.
  if (typeof navigation.navigate === 'function') {
    navigation.navigate('Main', { screen: 'ChatTab', params: { userId } });
    return;
  }

  // Fallback for nested navigation objects.
  const parent = navigation?.getParent?.();
  if (parent && typeof parent.navigate === 'function') {
    parent.navigate('Main', { screen: 'ChatTab', params: { userId } });
  }
}
