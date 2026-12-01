import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { PostDetailsScreen } from '../src/pages/feed/PostDetailsScreen.tsx';

jest.mock('react-native', () => ({ View: 'View', ScrollView: 'ScrollView', Pressable: 'Pressable', TextInput: 'TextInput', Modal: 'Modal', Image: 'Image' }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('../src/components/feed/FeedVideo.tsx', () => ({ FeedVideo: 'FeedVideo' }));
jest.mock('../src/components/PlaceLink.tsx', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/components/Header.tsx', () => ({ Header: 'Header' }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/Tags.tsx', () => ({ ActTag: 'ActTag' }));
jest.mock('../src/store/appStore.ts', () => ({
  useAppStore: (selector: (state: typeof mockState) => unknown) => selector(mockState),
}));

const mockState = {
  posts: [{ id: 1, text: 'Original' }, { id: 2, text: 'Another' }],
  outings: [],
  commentsByPost: {},
  likedPosts: {},
  commentVotes: {},
  fetchPostComments: jest.fn(),
};

it('fetches comments once per opened post when the store replaces post objects', async () => {
  const screen = (postId: number) => (
    <PostDetailsScreen route={{ params: { postId } }} navigation={{}} />
  );
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(screen(1)); });
  mockState.posts = mockState.posts.map((post) => ({ ...post }));
  await act(async () => { renderer.update(screen(1)); });
  await act(async () => { renderer.update(screen(2)); });
  expect(mockState.fetchPostComments.mock.calls).toEqual([[1], [2]]);
  await act(async () => { renderer.unmount(); });
});
