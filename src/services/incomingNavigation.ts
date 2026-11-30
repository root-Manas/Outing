import { Linking, NativeModules, Platform } from 'react-native';
import { parseShareUrl, type ShareTarget } from './shareTarget';

export type IncomingTarget = ShareTarget | { kind: 'inbox' };

export function watchIncomingNavigation(receive: (target: IncomingTarget) => void) {
  let active = true;
  let revision = 0;
  const consumeAppleTap = (version: number) => {
    NativeModules.OutingPush?.consumeNotificationOpen?.().then((opened: boolean) => {
      if (opened && active && version === revision) receive({ kind: 'inbox' });
    }).catch(() => {});
  };
  const open = (url: string | null, version: number) => {
    if (!active || !url || version !== revision) return;
    if (url === 'outing://notifications') {
      if (Platform.OS === 'ios') NativeModules.OutingPush?.consumeNotificationOpen?.().catch(() => {});
      receive({ kind: 'inbox' });
      return;
    }
    const target = parseShareUrl(url);
    if (target) receive(target);
  };
  const subscription = Linking.addEventListener('url', ({ url }) => open(url, ++revision));
  if (Platform.OS === 'ios') consumeAppleTap(0);
  Linking.getInitialURL().then(url => open(url, 0)).catch(() => {});
  return () => { active = false; subscription.remove(); };
}
