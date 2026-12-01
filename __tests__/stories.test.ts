import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { NativeModules, Pressable } from 'react-native';
import { StoryRail } from '../src/components/feed/StoryRail.tsx';
import { photoFilterMatrix } from '../src/features/media/postMedia.ts';
import { publishStory, validateStoryAsset } from '../src/features/feed/stories.ts';
import { supabase } from '../src/lib/supabaseClient.ts';
import { uploadFileRequest } from '../src/features/media/uploadService.ts';

jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Image: 'Image', ScrollView: 'ScrollView', Modal: 'Modal',
  Pressable: 'Pressable', StyleSheet: { create: (styles: object) => styles },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
  PanResponder: { create: () => ({ panHandlers: {} }) },
  NativeModules: {
    OutingPostMedia: { prepare: jest.fn(), edit: jest.fn(), discard: jest.fn() },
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

jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn(), useIsFocused: () => true }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView', SafeAreaProvider: 'SafeAreaProvider' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/PlaceLink.tsx', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/components/feed/FeedGlyph.tsx', () => ({ FeedGlyph: 'FeedGlyph' }));
jest.mock('../src/components/feed/BoundedVideo.tsx', () => ({ BoundedVideo: 'BoundedVideo' }));
jest.mock('../src/features/media/mediaArea.ts', () => ({ readMediaArea: async () => undefined }));
jest.mock('../src/features/media/captureMedia.ts', () => ({
  pickComposerMedia: async () => ({ assets: [{ uri: 'file:///photo.jpg', type: 'image/jpeg' }] }),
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
it('waits for the story photo edit before reserving and uploading the filtered photo', async () => {
  let screen!: ReactTestRenderer;
  let finishPreview!: (uri: string) => void;
  const preview = new Promise<string>(resolve => { finishPreview = resolve; });
  NativeModules.OutingPostMedia.edit.mockResolvedValue('file:///thumb.jpg');
  await act(async () => { screen = create(React.createElement(StoryRail, { owner: 'owner' })); });
  const button = (text: string) => screen.root.findAllByType(Pressable).find(b =>
    b.findAllByProps({ children: text }).length > 0)!;
  const tapLabel = (label: string) => screen.root.findByProps({ accessibilityLabel: label }).props.onPress();
  try {
    await act(async () => { tapLabel('Add a story'); });
    await act(async () => { tapLabel('Choose photo or video'); });
    await act(async () => { button('Edit').props.onPress(); });
    NativeModules.OutingPostMedia.edit.mockReturnValueOnce(preview);
    await act(async () => {
      tapLabel('Warm photo filter');
      button('Post story').props.onPress();
    });
    expect(button('Post story').props.disabled).toBe(true);
    expect(supabase.rpc).not.toHaveBeenCalledWith('reserve_story_v1');
    await act(async () => { finishPreview('file:///preview.jpg'); });
    expect(button('Post story').props.disabled).toBe(false);
    NativeModules.OutingPostMedia.edit.mockResolvedValueOnce('file:///filtered.jpg');
    await act(async () => { button('Post story').props.onPress(); });
    expect(NativeModules.OutingPostMedia.edit).toHaveBeenLastCalledWith(
      'file:///photo.jpg', photoFilterMatrix('Warm'), 0, 0, 1, 1, false,
    );
    expect(uploadFileRequest).toHaveBeenCalledTimes(1);
    expect(uploadFileRequest).toHaveBeenCalledWith(expect.objectContaining({ uri: 'file:///filtered.jpg' }));
  } finally {
    await act(async () => { screen.unmount(); });
  }
});
