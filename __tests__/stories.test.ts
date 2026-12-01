import { NativeModules } from 'react-native';
import { publishStory, validateStoryAsset } from '../src/features/feed/stories.ts';
import { supabase } from '../src/lib/supabaseClient.ts';
import { uploadFileRequest } from '../src/features/media/uploadService.ts';

jest.mock('react-native', () => ({
  NativeModules: {
    OutingPostMedia: { prepare: jest.fn(), discard: jest.fn() },
  },
}));
jest.mock('../src/lib/supabaseRequest.ts', () => ({
  getFreshAccessToken: async () => 'fixture-token',
}));
jest.mock('../src/lib/supabaseClient.ts', () => ({
  supabase: { rpc: jest.fn(), functions: { invoke: jest.fn() } },
}));
jest.mock('../src/features/media/uploadService.ts', () => ({
  uploadFileRequest: jest.fn(),
}));

const clip = {
  uri: 'file:///camera.mov',
  type: 'video/quicktime',
  duration: 120,
};
beforeEach(() => {
  jest.resetAllMocks();
  NativeModules.OutingPostMedia.prepare.mockResolvedValue(
    'file:///temporary.mp4',
  );
  (supabase.rpc as jest.Mock).mockResolvedValue({ data: 'story-id' });
  (supabase.functions.invoke as jest.Mock).mockResolvedValue({
    data: { published: true },
  });
});
it('streams the sanitized export for a two-minute story and frees the temporary file', async () => {
  await publishStory('owner', clip);
  expect(uploadFileRequest).toHaveBeenCalledWith(
    expect.objectContaining({
      uri: 'file:///temporary.mp4',
      contentType: 'video/mp4',
      method: 'POST',
    }),
  );
  expect(NativeModules.OutingPostMedia.discard).toHaveBeenCalledWith(
    'file:///temporary.mp4',
  );
});
it('recognizes an already published story after a lost response', async () => {
  (supabase.functions.invoke as jest.Mock).mockResolvedValueOnce({ error: {} });
  (supabase.rpc as jest.Mock)
    .mockResolvedValueOnce({ data: 'story-id' })
    .mockResolvedValueOnce({ data: [{ id: 'story-id', author_id: 'owner' }] });
  await expect(publishStory('owner', clip)).resolves.toBeUndefined();
  expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
});
it('rejects clips over two minutes before reserving or uploading', () => {
  expect(() => validateStoryAsset({ ...clip, duration: 120.1 })).toThrow(
    '2 minutes',
  );
  expect(supabase.rpc).not.toHaveBeenCalled();
});
