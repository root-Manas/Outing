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
  session: { user: { id: 'owner' } },
  updatePost: jest.fn(),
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
it.each([true, false])('updates a shared-only caption after a successful save (%s)', async success => {
  const sharedPost = { id: 3, authorUserId: 'owner', text: 'Shared caption', user: 'You' };
  const route = { params: { postId: 3, sharedFor: 'owner', sharedPost } };
  const navigation = { setParams: jest.fn() };
  mockState.updatePost.mockResolvedValueOnce({ error: success ? null : 'Unavailable' });
  let screen!: ReactTestRenderer;
  await act(async () => { screen = create(<PostDetailsScreen route={route} navigation={navigation} />); });
  function button(label: string) {
    return screen.root.findAll(node => node.type === ('Pressable' as any))
      .find(node => node.findAll(child => child.type === ('Sans' as any) && child.props.children === label).length)!;
  }
  await act(async () => { button('Edit Post').props.onPress(); });
  const input = screen.root.findAll(node => node.type === ('TextInput' as any) && node.props.value === 'Shared caption')[0];
  await act(async () => { input.props.onChangeText('Revised'); });
  await act(async () => { await button('Save').props.onPress(); });
  expect(mockState.updatePost).toHaveBeenCalledWith(3, 'Revised', sharedPost);
  if (success) expect(navigation.setParams).toHaveBeenCalledWith({ sharedPost: { ...sharedPost, text: 'Revised' } });
  else expect(navigation.setParams).not.toHaveBeenCalled();
  expect(screen.root.findByType('Modal' as any).props.visible).toBe(!success);
  await act(async () => { screen.unmount(); });
});
