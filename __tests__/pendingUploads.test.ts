import AsyncStorage from '@react-native-async-storage/async-storage';
import { discardQueuedAvatar, enqueuePendingUpload, flushPendingUploads, uploadMedia, uploadFileRequest } from '../src/features/media/uploadService.ts';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(),
}));
import { supabase } from '../src/lib/supabaseClient.ts';
import { NativeModules } from 'react-native';
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { functions: { invoke: jest.fn() } } }));
jest.mock('../src/lib/supabaseRequest.ts', () => ({ getFreshAccessToken: async () => 'session', refreshSessionSingleFlight: jest.fn() }));
jest.mock('react-native', () => ({ NativeModules: { OutingPostMedia: { prepare: jest.fn(), preview: jest.fn(), discard: jest.fn() } } }));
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

describe('native uploads', () => {
  const originalXhr = global.XMLHttpRequest;
  const originalFetch = global.fetch;
  let stored: string;
  let status: number;
  const send = jest.fn();
  const open = jest.fn();
  const header = jest.fn();
  beforeEach(() => {
    stored = '[]';
    status = 200;
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async () => stored);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (_, value) => { stored = value; });
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({ data: { signedUrl: 'https://upload.test', publicUrl: 'https://cdn.test/photo', key: 'avatars/a/photo' } });
    NativeModules.OutingPostMedia.prepare.mockResolvedValue('file:///prepared.jpg');
    global.fetch = jest.fn();
    global.XMLHttpRequest = jest.fn().mockImplementation(() => ({
      open, setRequestHeader: header, upload: {},
      send(this: { status: number; onload: () => void }, body: unknown) {
        send(body);
        this.status = status;
        this.onload();
      },
    }));
  });
  afterEach(() => {
    global.XMLHttpRequest = originalXhr;
    global.fetch = originalFetch;
  });

  it.each(['file:///large.jpg', 'content://media/video/2'])('passes %s directly to native networking', async uri => {
    await uploadFileRequest({ url: 'https://storage.test/private', uri, contentType: 'image/jpeg', method: 'POST', headers: { Authorization: 'Bearer session' } });
    expect(open).toHaveBeenCalledWith('POST', 'https://storage.test/private');
    expect(header).toHaveBeenCalledWith('Authorization', 'Bearer session');
    expect(send).toHaveBeenCalledWith({ uri });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('sends a video poster and original in order using a single signing request', async () => {
    NativeModules.OutingPostMedia.preview.mockResolvedValue('file:///poster.jpg');
    (supabase.functions.invoke as jest.Mock).mockResolvedValueOnce({
      data: { signedUrl: 'original-put', previewSignedUrl: 'poster-put', publicUrl: 'original-read', key: 'posts/a/v1-test.mp4' },
    });
    const result = await uploadMedia('file:///clip.mp4', undefined, 'posts', { mimeType: 'video/mp4', userId: 'a', feedPreview: true });
    expect(result).toEqual({ success: true, url: 'original-read' });
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
    expect(supabase.functions.invoke).toHaveBeenCalledWith('generate-upload-url', expect.objectContaining({ body: expect.objectContaining({ preview: true }) }));
    expect(open.mock.calls).toEqual([['PUT', 'poster-put'], ['PUT', 'original-put']]);
    expect(NativeModules.OutingPostMedia.discard).toHaveBeenCalledWith('file:///poster.jpg');
  });

  it('does not send a second copy on an HTTP rejection', async () => {
    status = 403;
    const result = await uploadMedia('file:///photo.jpg');
    expect(result.code).toBe('UPLOAD_STATUS_FAILED');
    expect(send).toHaveBeenCalledTimes(1);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('retries avatar persistence using the uploaded URL after a failed profile write', async () => {
    await enqueuePendingUpload({ userId: 'a', target: 'avatar', uri: 'file:///picked.jpg' });
    const save = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await flushPendingUploads({ currentUserId: 'a', onAvatarUploaded: save });
    expect(JSON.parse(stored)[0].uploadedUrl).toBe('https://cdn.test/photo');
    await flushPendingUploads({ currentUserId: 'a', onAvatarUploaded: save });
    expect(save).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
    expect(NativeModules.OutingPostMedia.prepare).toHaveBeenCalledTimes(1);
    expect(stored).toBe('[]');
  });

  it('sends no file bytes when the signed key belongs to another account', async () => {
    const result = await uploadMedia('file:///photo.jpg', undefined, 'avatars', { userId: 'b' });
    expect(result.code).toBe('SESSION_EXPIRED');
    expect(NativeModules.OutingPostMedia.prepare).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
