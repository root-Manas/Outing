jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('../src/lib/supabaseClient.ts', () => ({supabase:{rpc:jest.fn()}}));
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState, FlatList, Modal, Platform, Pressable } from 'react-native';
import { AppNavigator } from '../src/app/AppNavigator.tsx';
import { FeedScreen } from '../src/pages/feed/FeedScreen.tsx';
import { FeedVideo } from '../src/components/feed/FeedVideo.tsx';
import Video from 'react-native-video';

jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', FlatList: 'FlatList', Image: 'Image',
  Modal: 'Modal', Pressable: 'Pressable', TextInput: 'TextInput', KeyboardAvoidingView: 'KeyboardAvoidingView',
  AppState: { currentState: 'active', addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: { addListener: () => ({ remove: jest.fn() }) }, BackHandler: { addEventListener: () => ({ remove: jest.fn() }) }, Platform: { OS: 'android' }, StyleSheet: { create: (x: object) => x, absoluteFill: {} },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('@react-navigation/bottom-tabs', () => ({ createBottomTabNavigator: () => ({ Navigator: 'TabNavigator', Screen: 'TabScreen' }) }));
jest.mock('@react-navigation/native-stack', () => ({ createNativeStackNavigator: () => ({ Navigator: 'StackNavigator', Screen: 'StackScreen' }) }));
jest.mock('react-native-image-picker', () => ({}));
jest.mock('react-native-video', () => ({ __esModule: true, default: 'Video', BufferingStrategyType: { DEPENDING_ON_MEMORY: 'DependingOnMemory' } }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('../src/components/feed/FeedGlyph.tsx', () => ({ FeedGlyph: 'FeedGlyph' }));
jest.mock('../src/components/feed/StoryRail.tsx', () => ({ StoryRail: 'StoryRail' }));
jest.mock('../src/components/PlaceLink.tsx', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/Tags.tsx', () => ({ ActTag: 'ActTag' }));
jest.mock('../src/components/NeoBtn.tsx', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/Header.tsx', () => ({ Header: 'Header' }));
jest.mock('../src/components/ActivityBubblePicker.tsx', () => ({ ActivityBubblePicker: 'ActivityBubblePicker' }));
jest.mock('../src/components/feed/PostPhotoEditor.tsx', () => ({ PostPhotoEditor: 'PostPhotoEditor' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/features/activities/activityService.ts', () => ({ useActivityCatalog: () => [] }));
jest.mock('../src/features/media/uploadService.ts', () => ({}));
jest.mock('../src/features/people/shareContent.ts', () => ({}));
jest.mock('../src/features/media/mediaArea.ts', () => ({}));
jest.mock('../src/features/outings/outingAttendance.ts', () => ({ useOutingInvitations: () => new Set(), joinOrRsvpOuting: jest.fn() }));
jest.mock('../src/store/appStore.ts', () => ({ useAppStore: (select: (state: typeof mockState) => unknown) => select(mockState), stableUserIdFromUuid: () => 8 }));

const mockState = {
  posts: [
    { id: 3, user: 'Maya', authorUserId: 'maya', text: 'Sunrise', mediaKind: 'image', mediaUrl: 'photo' },
    { id: 4, user: 'You', authorUserId: 'owner', text: 'Climb', mediaKind: 'video', mediaUrl: 'movie' },
    { id: 5, user: 'Maya', authorUserId: 'maya', text: 'Are we still meeting?', comments: 1 },
  ],
  session: { user: { id: 'owner' } }, profile: {}, outings: [], commentsByPost: {5: [{ id: 17, parentId: null, score: 1, user: 'Kit', text: 'Yes, at noon', createdAt: Date.now() }]}, fetchPostComments: jest.fn(async () => {}), likedPosts: {},
  savedPosts: [4], commentVotes: {}, fetchFeed: jest.fn(), likePost: jest.fn(),
};

it('expands text replies inside the feed while author and reaction taps remain independent', async () => {
  const navigate = jest.fn();
  let screen!: ReactTestRenderer;
  let item!: ReactTestRenderer;
  let header!: ReactTestRenderer;
  await act(async () => { screen = create(<FeedScreen navigation={{ navigate }} route={{}} />); });
  const list = () => screen.root.findByType(FlatList).props;
  const card = (index: number) => list().renderItem({ item: mockState.posts[index] });
  await act(async () => {
    item = create(card(0));
    header = create(list().ListHeaderComponent);
  });
  for (const label of ["View Maya's profile", 'Like post']) {
    item.root.findAllByProps({ accessibilityLabel: label })[0].props.onPress();
  }
  await act(async () => { item.update(card(2)); });
  await act(async () => { item.root.findByProps({ accessibilityLabel: 'Expand replies: Are we still meeting?' }).props.onPress(); });
  await act(async () => { item.update(card(2)); });
  expect(item.root.findByProps({ accessibilityLabel: 'Write a reply' })).toBeDefined();
  expect(item.root.findByProps({ children: 'Yes, at noon' })).toBeDefined();
  expect(mockState.fetchPostComments).toHaveBeenCalledWith(5);
  await act(async () => { item.root.findByProps({ accessibilityLabel: 'Collapse replies' }).props.onPress(); });
  await act(async () => { item.update(card(2)); });
  expect(item.root.findAllByProps({ accessibilityLabel: 'Write a reply' })).toHaveLength(0);
  expect(navigate.mock.calls).toEqual([['UserDetails', { userId: 8, userUid: 'maya' }]]);
  expect(mockState.likePost).toHaveBeenCalledWith(3);
  await act(async () => {header.root.findAllByType(Pressable)[2].props.onPress();});
  expect(list().data.map((post: {id:number}) => post.id)).toEqual([4]);
  await act(async () => { item.unmount(); header.unmount(); screen.unmount(); });
});

it('toggles playback in place and pauses offscreen', async () => {
  const render = (active: boolean) => <FeedVideo active={active} uri="movie" />;
  let tree!: ReactTestRenderer;
  await act(async () => {tree = create(render(true));});
  const video = () => tree.root.findByType(Video).props;
  const press = (label: string) => tree.root.findByProps({ accessibilityLabel: label }).props.onPress();
  expect(video()).toMatchObject({ paused: false, muted: true, controls: false, source: { bufferConfig: { maxBufferMs: 6000, backBufferDurationMs: 0 } } });
  await act(async () => { press('Unmute video'); press('Pause'); });
  expect(video()).toMatchObject({ paused: true, muted: false });
  await act(async () => { press('Play video'); });
  expect(video().paused).toBe(false);
  await act(async () => { tree.update(render(false)); });
  expect(tree.root.findAllByType(Video)).toHaveLength(0);

  await act(async () => { tree.unmount(); });
});


it('releases the active native player in the background and recreates it on resume', async () => {
  let notify = () => {};
  const listener = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, callback) => {
    notify = () => callback(AppState.currentState);
    return { remove: jest.fn() };
  });
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<FeedVideo uri="video" active />); });
    expect(tree.root.findAllByType(Video)).toHaveLength(1);
    await act(async () => { AppState.currentState = 'background'; notify(); });
    expect(tree.root.findAllByType(Video)).toHaveLength(0);
    await act(async () => { AppState.currentState = 'active'; notify(); });
    expect(tree.root.findAllByType(Video)).toHaveLength(1);
  } finally {
    AppState.currentState = 'active';
    await act(async () => { tree?.unmount(); });
    listener.mockRestore();
  }
});

it.each(['android', 'ios'] as const)('opens the floating creation menu on %s and routes each choice once', async os => {
  const previous = Platform.OS;
  const navigate = jest.fn();
  let app!: ReactTestRenderer;
  let tabs!: ReactTestRenderer;
  let bar!: ReactTestRenderer;
  Platform.OS = os;
  try {
    await act(async () => { app = create(<AppNavigator />); });
    const Main = app.root.findByProps({ name: 'Main' }).props.component;
    await act(async () => { tabs = create(<Main />); });
    const tabNavigator = tabs.root.find(node => typeof node.props.tabBar === 'function');
    expect(tabNavigator.props.backBehavior).toBe('fullHistory');
    const renderBar = tabNavigator.props.tabBar;
    await act(async () => { bar = create(renderBar({ state: { index: 1 }, navigation: { navigate } })); });
    for (const [label, param] of [['Story', 'openStory'], ['Post', 'openComposer']]) {
      navigate.mockClear();
      await act(async () => { bar.root.findByProps({ accessibilityLabel: 'Create' }).props.onPress(); });
      const modal = () => bar.root.findByType(Modal).props;
      expect(modal().visible).toBe(true);
      const action = bar.root.findByProps({ children: label }).parent!;
      await act(async () => { action.props.onPress(); });
      expect(modal().visible).toBe(false);
      if (os === 'ios') {
        expect(navigate).not.toHaveBeenCalled();
        await act(async () => { modal().onDismiss(); });
      }
      expect(navigate.mock.calls).toEqual([['FeedTab', { [param]: true }]]);
    }
  } finally {
    Platform.OS = previous;
    await act(async () => { bar?.unmount(); tabs?.unmount(); app?.unmount(); });
  }
});
