import AsyncStorage from '@react-native-async-storage/async-storage';
import { discardQueuedAvatar, enqueuePendingUpload } from '../src/services/uploadService';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(),
}));
jest.mock('../src/services/supabaseClient', () => ({ supabase: {} }));
jest.mock('@env', () => ({ SUPABASE_ANON_KEY: 'test' }), { virtual: true });

it('preserves other accounts and retains the latest avatar through concurrent queue writes', async () => {
  let stored = '[]';
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async () => stored);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (_, value) => { stored = value; });
  const enqueue = (userId: string, uri: string) => enqueuePendingUpload({ userId, uri, target: 'avatar' });
  await Promise.all([enqueue('a', 'old'), enqueue('b', 'other'), enqueue('a', 'new')]);
  expect(JSON.parse(stored).map((item: { uri: string }) => item.uri)).toEqual(['other', 'new']);
  await discardQueuedAvatar('a');
  expect(JSON.parse(stored)).toMatchObject([{ userId: 'b', uri: 'other' }]);
});

it('preserves the stored queue when it cannot be read', async () => {
  jest.clearAllMocks();
  (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(discardQueuedAvatar('a')).rejects.toThrow('storage unavailable');
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});
