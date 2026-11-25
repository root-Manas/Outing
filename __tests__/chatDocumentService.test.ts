import { NativeModules } from 'react-native';
import { discardChatDocument, pickChatDocument, saveChatDocument, uploadChatDocument } from '../src/services/chatDocumentService';

const mockUpload = jest.fn();
const mockDownload = jest.fn();
const mockRemove = jest.fn();
const mockFrom = jest.fn((_name: string) => ({ upload: mockUpload, download: mockDownload, remove: mockRemove }));
jest.mock('../src/services/supabaseClient', () => ({
  supabase: { storage: { from: (name: string) => mockFrom(name) } },
}));
jest.mock('react-native', () => ({
  NativeModules: { OutingChatDocuments: { pick: jest.fn(), save: jest.fn() } },
}));

const picker = NativeModules.OutingChatDocuments;
beforeEach(() => { jest.clearAllMocks(); });

it('preserves cancellation and safely reduces provider paths to a file name', async () => {
  picker.pick.mockResolvedValueOnce(null).mockResolvedValueOnce({ name: '../docs/proposal.docx', base64: 'AQI=' });
  await expect(pickChatDocument()).resolves.toBeNull();
  await expect(pickChatDocument()).resolves.toEqual({ name: 'proposal.docx', base64: 'AQI=' });
});

it.each(['', 'AA==', '/wA=', 'AP/+AQ==', 'Y2hhdCBmaWxl'])('uploads exact bytes and persists a private file reference for %s', async (base64) => {
  mockUpload.mockResolvedValueOnce({ error: null });
  const attachment = await uploadChatDocument(19, { base64, name: 'notes.bin' });
  expect(attachment).toEqual({ id: expect.any(Number), type: 'file', name: 'notes.bin' });
  const path = `19/${attachment.id}`;
  const [actualPath, body, options] = mockUpload.mock.calls[0];
  expect(actualPath).toBe(path);
  expect(Buffer.from(body).toString('base64')).toBe(base64);
  expect(options).toEqual({ contentType: 'application/octet-stream', upsert: false, cacheControl: '0' });
  await discardChatDocument(19, attachment.id);
  expect(mockRemove).toHaveBeenCalledWith([path]);
  expect(mockFrom.mock.calls).toEqual([['chat-documents'], ['chat-documents']]);
});

it('rejects oversized native reads before contacting storage', async () => {
  const oversized = 'AAAA'.repeat(Math.ceil((8 * 1024 * 1024 + 1) / 3));
  await expect(uploadChatDocument(7, { name: 'large.bin', base64: oversized })).rejects.toThrow('8 MB');
  expect(mockUpload).not.toHaveBeenCalled();
});

it('never launches export if the authenticated storage read fails', async () => {
  mockDownload.mockResolvedValueOnce({ error: new Error('permission denied') });
  await expect(saveChatDocument(7, { id: 2, type: 'file', name: 'private.pdf' }, () => true)).rejects.toThrow('unavailable');
  expect(picker.save).not.toHaveBeenCalled();
});

it('exports exact downloaded bytes through the system picker while its thread is open', async () => {
  const priorReader = globalThis.FileReader;
  class Reader {
    result = 'data:application/octet-stream;base64,/wA=';
    onload?: () => void;
    readAsDataURL() { this.onload?.(); }
  }
  globalThis.FileReader = Reader as unknown as typeof FileReader;
  try {
    mockDownload.mockResolvedValue({ data: {}, error: null });
    const file = { id: 5, type: 'file' as const, name: 'private.pdf' };
    await saveChatDocument(7, file, () => false);
    await saveChatDocument(7, file, () => true);
    expect(picker.save.mock.calls).toEqual([['private.pdf', '/wA=']]);
    expect(mockDownload).toHaveBeenCalledWith('7/5');
  } finally {
    globalThis.FileReader = priorReader;
  }
});
