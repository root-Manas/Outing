import { joinOuting } from '../src/services/outingAttendance';
import { supabase } from '../src/services/supabaseClient';
import { useAppStore } from '../src/store/appStore';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../src/services/supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/store/appStore', () => ({
  useAppStore: { getState: jest.fn() },
}));

const rpc = supabase.rpc as jest.Mock;
const sync = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (useAppStore.getState as jest.Mock).mockReturnValue({ syncBackendData: sync });
  sync.mockResolvedValue(undefined);
});

it.each(['confirmed', 'pending', 'already'])('refreshes the authoritative membership after %s', async status => {
  rpc.mockResolvedValue({ data: status, error: null });
  await expect(joinOuting(71)).resolves.toBe(status);
  expect(rpc).toHaveBeenCalledWith('change_outing_attendance_v1', { p_outing: 71 });
  expect(sync).toHaveBeenCalledWith({ force: true });
});

it.each(['blocked', 'full'])('returns %s without changing local membership', async status => {
  rpc.mockResolvedValue({ data: status, error: null });
  await expect(joinOuting(71)).resolves.toBe(status);
  expect(sync).not.toHaveBeenCalled();
});

it('surfaces a failed write and rejects unexpected RPC responses', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: new Error('Offline') });
  await expect(joinOuting(71)).rejects.toThrow('Offline');
  rpc.mockResolvedValueOnce({ data: null, error: null });
  await expect(joinOuting(71)).rejects.toThrow('Unknown outing attendance response');
  expect(sync).not.toHaveBeenCalled();
});
