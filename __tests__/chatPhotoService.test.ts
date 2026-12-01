import { chatPhotoSource, discardChatPhoto, resolvePhotoConversation, uploadChatPhoto, validatePhoto } from '../src/features/chat/chatPhotoService.ts';

jest.mock('../src/features/media/uploadService.ts', () => ({ uploadFileRequest: (...args: unknown[]) => mockUpload(...args) }));
jest.mock('../src/lib/supabaseRequest.ts', () => ({ getFreshAccessToken: async () => 'test-token' }));
const mockUpload = jest.fn();
const mockDownload = jest.fn();
const mockRemove = jest.fn();
const mockFrom = jest.fn((_bucket: string) => ({ upload: mockUpload, download: mockDownload, remove: mockRemove }));
const mockRpc = jest.fn();
jest.mock('../src/lib/supabaseClient.ts', () => ({
  supabase: { storage: { from: (...args: [string]) => mockFrom(...args) }, rpc: (...args: unknown[]) => mockRpc(...args) },
}));

const photo = { type: 'image/jpeg', uri: 'file:///photo.jpg', fileName: 'photo.jpg' };

beforeEach(() => { jest.clearAllMocks(); });
afterEach(() => { jest.restoreAllMocks(); });

it('rejects unsupported files and oversized photos before upload', async () => {
  expect(() => validatePhoto({ ...photo, type: 'video/mp4' })).toThrow('JPEG');
  await expect(uploadChatPhoto(42, { ...photo, fileSize: 8388609 })).rejects.toThrow('8 MB');
  expect(mockUpload).not.toHaveBeenCalled();
});

it('resolves a first direct message against the canonical backend conversation', async () => {
  mockRpc.mockResolvedValueOnce({ data: 42 });
  await expect(resolvePhotoConversation(undefined, 'other-user')).resolves.toBe(42);
  expect(mockRpc).toHaveBeenCalledWith('get_or_create_direct_conversation_v3', { p_target_user_id: 'other-user' });
  await expect(resolvePhotoConversation(42)).resolves.toBe(42);
  await expect(resolvePhotoConversation()).rejects.toThrow('synced conversation');
  expect(mockRpc).toHaveBeenCalledTimes(1);
});

it('uploads, prepares a native request and discards using the conversation-scoped private object key', async () => {
  const attachment = await uploadChatPhoto(42, photo);
  expect(attachment).toEqual({ id: expect.any(Number), type: 'image', name: 'photo.jpg' });
  const key = `42/${attachment.id}`;
  expect(mockUpload).toHaveBeenCalledWith(expect.objectContaining({
    url: expect.stringContaining('/functions/v1/chat-media?kind=photo&conversation=42&id=' + attachment.id),
    method: 'POST', uri: photo.uri, contentType: 'image/jpeg',
    headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
  }));

  const fetchSpy = jest.spyOn(globalThis, 'fetch');
  await expect(chatPhotoSource(42, attachment.id, 'viewer')).resolves.toEqual(expect.objectContaining({
    uri: expect.stringContaining('conversation=42&id=' + attachment.id + '&viewer=viewer'),
    headers: expect.objectContaining({Authorization:'Bearer test-token'}),
    cache: 'reload',
  }));
  expect(fetchSpy).not.toHaveBeenCalled();
  await discardChatPhoto(42, attachment.id);
  expect(mockRemove).toHaveBeenCalledWith([key]);
  expect(mockFrom.mock.calls).toEqual([['chat-photos']]);
});
