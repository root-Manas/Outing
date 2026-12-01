import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';
import { supabase } from '../src/lib/supabaseClient.ts';
import { useAppStore } from '../src/store/appStore.ts';
import { checkDeviceEnrollment, refreshPushRegistration, signOutDevice, setPushEnabled } from '../src/features/notifications/pushRegistration.ts';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' }, NativeModules: { OutingPush: { getInstallId: jest.fn(), getRegistration: jest.fn() } },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/features/permissions/permissionService.ts', () => ({ requestNotificationsPermissionOS: async () => 'granted' }));
jest.mock('../src/store/appStore.ts', () => ({ useAppStore: { getState: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  (useAppStore.getState as jest.Mock).mockReturnValue({ session: { user: { id: 'owner' } } });
  NativeModules.OutingPush.getInstallId.mockResolvedValue('install');
  NativeModules.OutingPush.getRegistration.mockResolvedValue({ token: 'token-a', environment: 'fcm' });
  (supabase.rpc as jest.Mock).mockResolvedValue({ error: null });
});

it('verifies an opted-in phone against the server before showing alerts as enabled', async () => {
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');
  await setPushEnabled('owner', true);
  await expect(checkDeviceEnrollment('owner')).resolves.toBe('on');
  expect(supabase.rpc).toHaveBeenCalledTimes(2);
  NativeModules.OutingPush.getRegistration.mockResolvedValue(null);
  await expect(checkDeviceEnrollment('owner')).resolves.toBe('blocked');
  expect(supabase.rpc).toHaveBeenLastCalledWith('register_my_push_installation_v1', expect.objectContaining({ p_token: null }));
});

it('keeps opted-out installations silent on startup', async () => {
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  await refreshPushRegistration('owner');
  expect(NativeModules.OutingPush.getRegistration).not.toHaveBeenCalled();
  expect(supabase.rpc).not.toHaveBeenCalled();
});

it('persists consent after enrollment and reconciles rotated tokens', async () => {
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');
  await setPushEnabled('owner', true);
  await refreshPushRegistration('owner');
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  NativeModules.OutingPush.getRegistration.mockResolvedValue({ token: 'token-b', environment: 'fcm' });
  await refreshPushRegistration('owner');
  expect(supabase.rpc).toHaveBeenLastCalledWith('register_my_push_installation_v1',
    expect.objectContaining({ p_owner: 'owner', p_installation: 'install', p_token: 'token-b' }));
  await setPushEnabled('owner', false);
  expect(supabase.rpc).toHaveBeenLastCalledWith('register_my_push_installation_v1', expect.objectContaining({ p_token: null }));
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('@outing.push.enabled.owner', 'false');
});

it('does not save enrollment on failure or after switching accounts', async () => {
  (supabase.rpc as jest.Mock).mockResolvedValue({ error: new Error('failed') });
  await expect(setPushEnabled('owner', true)).rejects.toThrow('Could not save');
  (useAppStore.getState as jest.Mock).mockReturnValue({ session: { user: { id: 'someone-else' } } });
  await expect(setPushEnabled('owner', true)).rejects.toThrow('Sign in again');
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

it('keeps the account signed in when detaching its push token fails', async () => {
  const signOut = jest.fn();
  (useAppStore.getState as jest.Mock).mockReturnValue({session:{user:{id:'owner'}}, signOut});
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({error: new Error('offline')});
  await expect(signOutDevice('owner')).rejects.toThrow('device registration');
  expect(signOut).not.toHaveBeenCalled();
});

it('restores the device token if logout fails and preserves the saved enrollment choice', async () => {
  const signOut = jest.fn().mockResolvedValue({error:'could not sign out'});
  (useAppStore.getState as jest.Mock).mockReturnValue({session:{user:{id:'owner'}}, signOut});
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');
  await expect(signOutDevice('owner')).rejects.toThrow('could not sign out');
  expect((supabase.rpc as jest.Mock).mock.calls.map(c => c[1].p_token)).toEqual([null, 'token-a']);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

it('keeps the sign-out error and retries registration on refresh if restoration fails', async () => {
  const signOut = jest.fn().mockResolvedValue({error:'could not sign out'});
  (useAppStore.getState as jest.Mock).mockReturnValue({session:{user:{id:'owner'}}, signOut});
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({error:null}).mockResolvedValueOnce({error:new Error('offline')});
  await expect(signOutDevice('owner')).rejects.toThrow('could not sign out');
  await refreshPushRegistration('owner');
  expect((supabase.rpc as jest.Mock).mock.calls.map(c => c[1].p_token)).toEqual([null, 'token-a', 'token-a']);
});
