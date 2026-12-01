import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { SharedItemScreen } from '../src/pages/shared/SharedItemScreen.tsx';
import { useAppStore } from '../src/store/appStore.ts';
import { outingAccess } from '../src/features/outings/outingAccess.ts';
import { supabase } from '../src/lib/supabaseClient.ts';

jest.mock('react-native', () => ({ View: 'View', ActivityIndicator: 'ActivityIndicator' }));
jest.mock('../src/components/Header.tsx', () => ({ Header: 'Header' }));
jest.mock('../src/components/NeoBtn.tsx', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('@env', () => ({ SUPABASE_URL: 'https://example.invalid' }), { virtual: true });
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(),
}));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

const event = { title: 'Private walk', is_private: true, host_id: '11111111-1111-4111-8111-111111111111',
  start_time: '2100-01-10T10:00:00Z', join_mode: 'host_review', max_attendees: 5, attendance_count: 1 };
const navigation = { replace: jest.fn(), goBack: jest.fn() };
const route = { params: { kind: 'outing', id: 4 } };
const membership = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle: jest.fn() };
let tree: ReactTestRenderer;

async function openLink() {
  await act(async () => { tree = create(<SharedItemScreen route={route} navigation={navigation} />); });
}
beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({ session: { user: { id: 'guest' } }, currentUserId: 7, outings: [], outingParticipants: {} });
  (supabase.rpc as jest.Mock).mockResolvedValue({ data: event, error: null });
  (supabase.from as jest.Mock).mockReturnValue(membership);
});
afterEach(async () => { await act(async () => tree?.unmount()); });

it('opens a cold private invitation with the correct action before bootstrap', async () => {
  membership.maybeSingle.mockResolvedValueOnce({ data: { status: 'invited' }, error: null });
  await openLink();
  expect(supabase.from).toHaveBeenCalledWith('outing_attendees');
  expect(membership.eq.mock.calls).toEqual([['outing_id', 4], ['user_id', 'guest']]);
  const { outings, outingParticipants } = useAppStore.getState();
  expect(outingParticipants).toEqual({ 4: { 7: 'invited' } });
  expect(outingAccess(outings[0], { userId: 7, uid: 'guest', status: outingParticipants[4][7], now: Date.now() }).kind).toBe('invited');
  expect(navigation.replace).toHaveBeenCalledWith('OutingDetails', { outingId: 4, sharedOuting: outings[0], sharedFor: 'guest' });
});

it('drops the earlier account’s private result when the account changes during the membership lookup', async () => {
  let finish!: () => void;
  membership.maybeSingle.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ data: { status: 'invited' }, error: null });
  }));
  await openLink();
  expect(membership.maybeSingle).toHaveBeenCalledTimes(1);
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({ data: null, error: null });
  await act(async () => { useAppStore.setState({ session: { user: { id: 'other' } }, currentUserId: 8 }); });
  await act(async () => finish());
  expect(useAppStore.getState().outings).toEqual([]);
  expect(useAppStore.getState().outingParticipants).toEqual({});
  expect(navigation.replace).not.toHaveBeenCalled();
});
