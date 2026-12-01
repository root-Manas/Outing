import { Linking, NativeModules, Platform } from 'react-native';
import { parseShareUrl, type ShareTarget } from '../people/shareTarget.ts';

import { notificationId } from './notificationId.ts';

export type IncomingTarget = ShareTarget | { kind: 'inbox'; id?: string };

function inboxTarget(url: string): IncomingTarget | null {
  if (!/^outing:\/\/notifications(?:[/?#]|$)/.test(url)) return null;
  const match = /^outing:\/\/notifications\/([1-9]\d*)$/.exec(url);
  const id = notificationId(match?.[1]);
  return id ? { kind: 'inbox', id } : { kind: 'inbox' };
}

export function watchIncomingNavigation(receive: (target: IncomingTarget) => void) {
  let active = true;
  let revision = 0;
  const consumeAppleTap = (version: number) => {
    NativeModules.OutingPush?.consumeNotificationOpen?.().then((opened: boolean | string) => {
      if (opened && active && version === revision) receive(typeof opened === 'string' ? inboxTarget(opened) || { kind: 'inbox' } : { kind: 'inbox' });
    }).catch(() => {});
  };
  const open = (url: string | null, version: number) => {
    if (!active || !url || version !== revision) return;
    const inbox = inboxTarget(url);
    if (inbox) {
      if (Platform.OS === 'ios') NativeModules.OutingPush?.consumeNotificationOpen?.().catch(() => {});
      receive(inbox);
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
