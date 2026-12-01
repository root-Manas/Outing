jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('@env', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
}), { virtual: true });

import { joinOuting, leaveOuting } from '../src/features/outings/outingAttendance.ts';
import { supabase } from '../src/lib/supabaseClient.ts';
import { useAppStore } from '../src/store/appStore.ts';

jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const sync = jest.fn(() => new Promise<void>(() => {}));
const originalSync = useAppStore.getState().syncBackendData;
beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({
    session: { user: { id: 'account-a' } }, currentUserId: 1, attendanceWriteRevision: 0,
    outingParticipants: {}, outings: [{ id: 71, attendees: 1, invitedUserIds: [], visibility: 'public' } as any],
    syncBackendData: sync,
  });
});
afterEach(() => { useAppStore.setState({ syncBackendData: originalSync }); });

it('shows the committed seat before background synchronization finishes, including retries', async () => {
  rpc.mockResolvedValueOnce({data:{decision:'confirmed',seats:2}}).mockResolvedValueOnce({data:{decision:'already',seats:2}});
  await expect(joinOuting(71)).resolves.toBe('confirmed');
  expect(rpc).toHaveBeenCalledWith('set_my_outing_attendance_v2', { p_outing: 71, p_leave:false });
  expect(useAppStore.getState().outingParticipants[71][1]).toBe('confirmed');
  await expect(joinOuting(71)).resolves.toBe('already');
  expect(useAppStore.getState().outings[0].attendees).toBe(2);
  expect(sync).toHaveBeenCalled();
});

it('withdraws a pending request without changing the authoritative seat count', async () => {
  rpc.mockResolvedValueOnce({data:{decision:'pending',seats:1}}).mockResolvedValueOnce({data:{decision:'left',seats:1}});
  await expect(joinOuting(71)).resolves.toBe('pending');
  await expect(leaveOuting(71)).resolves.toBe('left');
  expect(useAppStore.getState().outingParticipants[71][1]).toBeUndefined();
  expect(useAppStore.getState().outings[0].attendees).toBe(1);
});

it('removes a declined private invitation from the account immediately', async () => {
  useAppStore.setState({ outings: [{id:71,visibility:'private',invitedUserIds:[1]} as any], outingParticipants:{71:{1:'invited'}} });
  rpc.mockResolvedValue({data:{decision:'left',seats:null}});
  await leaveOuting(71);
  expect(useAppStore.getState().outings).toHaveLength(0);
  expect(useAppStore.getState().outingParticipants[71][1]).toBeUndefined();
});

it('keeps the guest out when an outing is full or blocked', async () => {
  rpc.mockResolvedValueOnce({data:{decision:'full',seats:5}}).mockResolvedValueOnce({data:{decision:'blocked',seats:null}});
  await expect(joinOuting(71)).resolves.toBe('full');
  await expect(joinOuting(71)).resolves.toBe('blocked');
  expect(useAppStore.getState().outingParticipants[71][1]).toBeUndefined();
  expect(useAppStore.getState().outings[0].attendees).toBe(5);
});

it('ignores a delayed receipt from an account that signed out', async () => {
  let finish!: (reply: unknown) => void;
  rpc.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const result = joinOuting(71);
  useAppStore.setState({session:{user:{id:'account-b'}}});
  finish({data:{decision:'confirmed',seats:2}});
  await result;
  expect(useAppStore.getState().outingParticipants).toEqual({});
  expect(sync).not.toHaveBeenCalled();
});

it('surfaces failed writes and unexpected responses', async () => {
  rpc.mockResolvedValueOnce({error:new Error('Offline')}).mockResolvedValueOnce({data:{decision:'unknown'}});
  await expect(joinOuting(71)).rejects.toThrow('Offline');
  await expect(joinOuting(71)).rejects.toThrow('Unknown outing attendance response');
  expect(sync).not.toHaveBeenCalled();
});

it('submits the trimmed departure reason in the same RPC that releases the seat', async () => {
  rpc.mockResolvedValue({data:{decision:'left',seats:1}});
  await leaveOuting(71,'  Plans changed  ');
  expect(rpc).toHaveBeenCalledWith('leave_outing_with_reason_v1',{p_outing:71,p_reason:'Plans changed'});
});
