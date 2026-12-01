import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { NativeModules } from 'react-native';
import { PostPhotoEditor } from '../src/components/feed/PostPhotoEditor.tsx';
import { entirePhoto, photoFilterMatrix, postPhotoFilters } from '../src/features/media/postMedia.ts';

jest.mock('react-native', () => ({
  View: 'View', ScrollView: 'ScrollView', Image: 'Image', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator',
  NativeModules: { OutingPostMedia: { edit: jest.fn(async (_src, f) => 'file:///' + f + '.jpg'), discard: jest.fn() } },
  PanResponder: { create: () => ({panHandlers: {}}) }, useWindowDimensions: () => ({ width:390, height:800 }),
}));
jest.mock('../src/theme/ThemeContext.tsx', () => ({useTheme: () => ({t:{}})}));
jest.mock('../src/components/Wordmark.tsx', () => ({Sans: 'Sans'}));

it('renders filtered thumbnails, applies the same filter to the actual photo, and crops on explicit apply', async () => {
  const edit = jest.fn(async () => true);
  const cropMode = jest.fn();
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<PostPhotoEditor source="file:///source.jpg" preview="file:///photo.jpg" filter="Original" crop={entirePhoto} busy={false} aspect={2} onEdit={edit} onCropModeChange={cropMode}/>);
  });
  expect(NativeModules.OutingPostMedia.edit).toHaveBeenCalledTimes(postPhotoFilters.length);
  expect(renderer.root.findAll(node => node.props.source?.uri === `file:///${photoFilterMatrix('Warm')}.jpg`).length).toBeGreaterThan(0);
  await act(async () => renderer.root.findByProps({accessibilityLabel:'Warm photo filter'}).props.onPress());
  expect(edit).toHaveBeenCalledWith('Warm',entirePhoto);
  await act(async () => renderer.root.findByProps({accessibilityLabel:'Crop photo'}).props.onPress());
  expect(cropMode).toHaveBeenLastCalledWith(true);
  const pressText = (text: string) => renderer.root.findAll(node => node.type === ('Sans' as any) && node.props.children === text)[0].parent!.props.onPress();
  await act(async () => pressText('Portrait'));
  await act(async () => pressText('Apply'));
  expect(edit).toHaveBeenLastCalledWith('Original',{x:0.3,y:0,width:0.4,height:1});
  expect(cropMode).toHaveBeenLastCalledWith(false);
  await act(async () => renderer.unmount());
  expect(NativeModules.OutingPostMedia.discard).toHaveBeenCalledTimes(postPhotoFilters.length);
});
