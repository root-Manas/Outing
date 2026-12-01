import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import { requestNotificationsPermissionOS } from '../permissions/permissionService.ts';
import { supabase } from '../../lib/supabaseClient.ts';
import { useAppStore } from '../../store/appStore.ts';

type Registration = { token: string; environment: 'fcm' | 'apns' | 'apns-sandbox' };
type PushModule = {
  getRegistration(prompt: boolean): Promise<Registration | null>;
  getInstallId(): Promise<string>;
};
const preferenceKey = (owner: string) => `@outing.push.enabled.${owner}`;
let pending = Promise.resolve();
let synced = '';

function serialize<T>(operation: () => Promise<T>) {
  const result = pending.then(operation);
  pending = result.then(() => {}, () => {});
  return result;
}

export const pushEnabled = async (owner: string) => (await AsyncStorage.getItem(preferenceKey(owner))) === 'true';

async function sync(owner: string, prompt: boolean, enabled: boolean, verify = false) {
  const native = NativeModules.OutingPush as PushModule | undefined;
  if (!native || !['ios', 'android'].includes(Platform.OS)) throw new Error('Push notifications require an updated mobile build.');
  const session = useAppStore.getState().session;
  if (!session || session.user.id !== owner) throw new Error('Sign in again to change push settings.');
  if (enabled && prompt && Platform.OS === 'android' && await requestNotificationsPermissionOS() !== 'granted') {
    throw new Error('Allow notifications in your device settings and try again.');
  }
  const installation = await native.getInstallId();
  const registration = enabled ? await native.getRegistration(prompt) : null;
  if (prompt && enabled && !registration) throw new Error('Allow notifications in your device settings and try again.');
  if (useAppStore.getState().session?.user?.id !== owner) throw new Error('The signed-in account changed.');
  const fingerprint = JSON.stringify([owner, session.user.last_sign_in_at, installation, registration]);
  if (fingerprint !== synced || !enabled || prompt || verify) {
    const { error } = await supabase.rpc('register_my_push_installation_v1', {
      p_owner: owner, p_installation: installation, p_platform: Platform.OS,
      p_environment: registration?.environment ?? null, p_token: registration?.token ?? null,
    });
    if (error) throw new Error('Could not save this device registration. Please try again.');
    synced = fingerprint;
  }
  return Boolean(registration);
}

export function checkDeviceEnrollment(owner: string) {
  return serialize(async () => {
    if (!await pushEnabled(owner)) return 'off' as const;
    return await sync(owner, false, true, true) ? 'on' as const : 'blocked' as const;
  });
}

export function setPushEnabled(owner: string, enabled: boolean) {
  return serialize(async () => {
    await sync(owner, enabled, enabled);
    await AsyncStorage.setItem(preferenceKey(owner), String(enabled));
  });
}

export function refreshPushRegistration(owner: string) {
  return serialize(async () => {
    if (await pushEnabled(owner)) await sync(owner, false, true);
  });
}

export function signOutDevice(owner: string) {
  return serialize(async () => {
    const state = useAppStore.getState();
    if (state.session?.user.id !== owner) throw new Error('Your account changed. Try again.');
    const enrolled = await pushEnabled(owner);
    if (enrolled) await sync(owner, false, false);
    const { error } = await state.signOut();
    if (error) {
      if (enrolled && useAppStore.getState().session?.user.id === owner) {
        await sync(owner, false, true, true).catch(() => undefined);
      }
      throw new Error(error);
    }
    synced = '';
  });
}
