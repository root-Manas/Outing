import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { FlatList, Pressable } from 'react-native';
import { FeedScreen } from '../src/screens/FeedScreen';
import { FeedVideo } from '../src/components/FeedVideo';
import Video from 'react-native-video';

jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', FlatList: 'FlatList', Image: 'Image',
  Modal: 'Modal', Pressable: 'Pressable', TextInput: 'TextInput', KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'android' }, StyleSheet: { create: (x: object) => x, absoluteFill: {} },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
jest.mock('react-native-image-picker', () => ({}));
jest.mock('react-native-video', () => 'Video');
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('../src/components/FeedGlyph', () => ({ FeedGlyph: 'FeedGlyph' }));
jest.mock('../src/components/StoryRail', () => ({ StoryRail: 'StoryRail' }));
jest.mock('../src/components/PlaceLink', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/components/Wordmark', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/Tags', () => ({ ActTag: 'ActTag' }));
jest.mock('../src/components/NeoBtn', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/Header', () => ({ Header: 'Header' }));
jest.mock('../src/components/ActivityBubblePicker', () => ({ ActivityBubblePicker: 'ActivityBubblePicker' }));
jest.mock('../src/components/PostPhotoEditor', () => ({ PostPhotoEditor: 'PostPhotoEditor' }));
jest.mock('../src/theme/ThemeContext', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/services/activityService', () => ({ useActivityCatalog: () => [] }));
jest.mock('../src/services/uploadService', () => ({}));
jest.mock('../src/services/shareContent', () => ({}));
jest.mock('../src/services/mediaArea', () => ({}));
jest.mock('../src/services/outingAttendance', () => ({ useOutingInvitations: () => new Set() }));
jest.mock('../src/store/appStore', () => ({ useAppStore: (select: (state: typeof mockState) => unknown) => select(mockState), stableUserIdFromUuid: () => 8 }));

const mockState = {
  posts: [
    { id: 3, user: 'Maya', authorUserId: 'maya', text: 'Sunrise', mediaKind: 'image', mediaUrl: 'photo' },
    { id: 4, user: 'You', authorUserId: 'owner', text: 'Climb', mediaKind: 'video', mediaUrl: 'movie' },
  ],
  session: { user: { id: 'owner' } }, profile: {}, outings: [], commentsByPost: {}, likedPosts: {},
  savedPosts: [4], commentVotes: {}, fetchFeed: jest.fn(), likePost: jest.fn(),
};

it('routes author and post taps separately and filters the ranked feed', async () => {
  const navigate = jest.fn();
  let screen!: ReactTestRenderer;
  let item!: ReactTestRenderer;
  let header!: ReactTestRenderer;
  await act(async () => { screen = create(<FeedScreen navigation={{ navigate }} route={{}} />); });
  const list = () => screen.root.findByType(FlatList).props;
  await act(async () => {
    item = create(list().renderItem({ item: mockState.posts[0] }));
    header = create(list().ListHeaderComponent);
  });
  for (const label of ["View Maya's profile", 'Open post: Sunrise', 'Open photo post', 'Like post']) {
    item.root.findAllByProps({ accessibilityLabel: label })[0].props.onPress();
  }
  expect(navigate.mock.calls).toEqual([
    ['UserDetails', { userId: 8, userUid: 'maya' }], ['PostDetails', { postId: 3 }], ['PostDetails', { postId: 3 }],
  ]);
  expect(mockState.likePost).toHaveBeenCalledWith(3);
  await act(async () => {header.root.findAllByType(Pressable)[2].props.onPress();});
  expect(list().data.map((post: {id:number}) => post.id)).toEqual([4]);
  await act(async () => { item.unmount(); header.unmount(); screen.unmount(); });
});

it('keeps video controls independent of the post hit target and pauses offscreen', async () => {
  const open = jest.fn();
  const render = (active: boolean) => <FeedVideo active={active} uri="movie" onOpen={open} />;
  let tree!: ReactTestRenderer;
  await act(async () => {tree = create(render(true));});
  const video = () => tree.root.findByType(Video).props;
  const press = (label: string) => tree.root.findByProps({ accessibilityLabel: label }).props.onPress();
  expect(video()).toMatchObject({ paused: false, muted: true, controls: false });
  await act(async () => { press('Unmute video'); press('Pause'); });
  expect(video()).toMatchObject({ paused: true, muted: false });
  expect(open).toHaveBeenCalledTimes(0);
  await act(async () => { press('Play'); tree.update(render(false)); });
  expect(video().paused).toBe(true);
  press('Open post');
  expect(open).toHaveBeenCalledTimes(1);
  await act(async () => { tree.unmount(); });
});
