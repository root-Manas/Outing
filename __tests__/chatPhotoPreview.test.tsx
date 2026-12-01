import React from 'react';
import { create,act, type ReactTestRenderer } from 'react-test-renderer';
import { ChatPhotoPreview } from '../src/components/chat/ChatPhotoPreview.tsx';

jest.mock('../src/theme/ThemeContext.tsx', () => ({useTheme: () => ({t: {surfaceHigh: '#eee', border: '#aaa'}})}));
jest.mock('react-native', () => ({ActivityIndicator:'ActivityIndicator',Image:'Image',View:'View'}));
jest.mock('../src/components/Wordmark.tsx', () => ({Sans:'Sans'}));
const mockSource = jest.fn();
jest.mock('../src/features/chat/chatPhotoService.ts', () => ({chatPhotoSource:(...args: unknown[]) => mockSource(...args)}));

it('loads a private inline image on mount and isolates the native cache by viewer', async () => {
  mockSource.mockResolvedValue({uri:'https://test.invalid/chat-media?kind=photo&conversation=8&id=4&viewer=member',headers:{Authorization:'Bearer test'}});
  let tree!:ReactTestRenderer;
  await act(async () => { tree=create(<ChatPhotoPreview viewer="member" conversationId={8} attachmentId={4} color="white" />); });
  expect(mockSource).toHaveBeenCalledWith(8,4,'member');
  const image=tree.root.findByProps({accessibilityLabel:'Chat photo'});
  expect(image.props.source).toMatchObject({uri:expect.stringContaining('viewer=member'),headers:{Authorization:'Bearer test'}});
  await act(async () => { image.props.onError(); });
  expect(tree.root.findAllByProps({accessibilityLabel:'Chat photo'})).toHaveLength(0);
  await act(async () => { tree.unmount(); });
});
