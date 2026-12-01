import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { FlatList, Modal, Pressable } from 'react-native';
import { FeedScreen } from '../src/pages/feed/FeedScreen.tsx';

jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('../src/lib/supabaseClient.ts', () => ({supabase:{rpc:jest.fn()}}));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', FlatList: 'FlatList', Image: 'Image',
  Modal: 'Modal', Pressable: 'Pressable', TextInput: 'TextInput', KeyboardAvoidingView: 'KeyboardAvoidingView',
  AppState: { currentState: 'active', addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: { addListener: () => ({ remove: jest.fn() }) }, BackHandler: { addEventListener: () => ({ remove: jest.fn() }) }, Platform: { OS: 'android' }, StyleSheet: { create: (x: object) => x, absoluteFill: {} },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }) }));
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
  posts: [], session: {user: {id:'owner'}}, profile: {initials:'AB',city:'Pune',activities:['running']},
  outings: [], savedPosts: [], likedPosts: {}, commentsByPost: {}, commentVotes: {},
  fetchFeed: jest.fn(), createPost: jest.fn(), syncBackendData: jest.fn(), addComment: jest.fn(), updatePost: jest.fn(),
};

it('keeps a failed draft open and publishes it once when Retry succeeds', async () => {
  const navigation = {setParams: jest.fn(), navigate: jest.fn()};
  mockState.createPost.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  let screen!: ReactTestRenderer;
  await act(async () => {screen = create(<FeedScreen navigation={navigation} route={{params:{openComposer:true}}}/>);});
  try {
    const composer = () => screen.root.findAllByType(Modal)[0];
    const caption = () => composer().findByProps({accessibilityLabel:'Caption'});
    const publish = () => composer().findAllByType(Pressable).find(button =>
      button.findAllByProps({children:'Publish'}).length > 0)!;
    expect(composer().props.visible).toBe(true);
    expect(publish().props.disabled).toBe(true);
    await act(async () => caption().props.onChangeText('Meet at the north gate'));
    await act(async () => {await publish().props.onPress();});
    expect(composer().props.visible).toBe(true);
    expect(caption().props.value).toBe('Meet at the north gate');
    expect(composer().findByProps({children:'Could not publish. Try again.'})).toBeTruthy();
    await act(async () => {const button = publish(); await Promise.all([button.props.onPress(), button.props.onPress()]);});
    expect(mockState.createPost).toHaveBeenCalledTimes(2);
    expect(mockState.createPost).toHaveBeenLastCalledWith(expect.objectContaining({authorUserId:'owner',text:'Meet at the north gate'}));
    expect(composer().props.visible).toBe(false);
  } finally { await act(async () => screen.unmount()); }
});


it('keeps a newer reply and draft while an earlier submission finishes', async () => {
  let complete!: (ok: boolean) => void;
  mockState.addComment.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
  const post = {id: 55, authorUserId: 'owner', text: 'Video'};
  let screen!: ReactTestRenderer;
  await act(async () => { screen = create(<FeedScreen navigation={{}} route={{}}/>); });
  const card = () => screen.root.findByType(FlatList).props.renderItem({item: post}).props;
  try {
    await act(async () => {
      card().onChangeCommentDraft(post.id, 'First reply');
      card().onSetReplyTo(post.id, 8);
    });
    let send!: Promise<void>;
    await act(async () => { send = card().onSubmitComment(post.id); });
    await act(async () => {
      card().onChangeCommentDraft(post.id, 'Second reply');
      card().onSetReplyTo(post.id, 9);
    });
    await act(async () => { complete(true); await send; });
    expect(mockState.addComment).toHaveBeenCalledWith(post.id, 'First reply', 8);
    expect(card().commentDraft).toBe('Second reply');
    expect(card().replyToCommentId).toBe(9);
  } finally { await act(async () => screen.unmount()); }
});

it('pauses video during post actions and keeps a failed caption editable for retry', async () => {
  const post = {id: 55, text: 'Original', authorUserId: 'owner', mediaKind: 'video', mediaUrl: 'video'};
  let complete!: (result: any) => void;
  mockState.updatePost.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
  let screen!: ReactTestRenderer;
  await act(async () => { screen = create(<FeedScreen navigation={{}} route={{}}/>); });
  const list = () => screen.root.findByType(FlatList);
  const card = () => list().props.renderItem({item: post}).props;
  const modal = () => screen.root.findAllByType(Modal).find(item => item.props.visible)!;
  try {
    await act(async () => list().props.onViewableItemsChanged({viewableItems: [{item: post}]}));
    expect(card().playing).toBe(true);
    await act(async () => card().onOpenOverflow(post, true));
    expect(card().playing).toBe(false);
    await act(async () => modal().findByProps({children: 'Edit post'}).parent!.props.onPress());
    expect(card().playing).toBe(false);
    const input = () => modal().findByProps({placeholder: 'Update your post…'});
    await act(async () => input().props.onChangeText('Changed'));
    let save!: Promise<void>;
    await act(async () => { save = modal().findByProps({children: 'Save'}).props.onPress(); });
    expect(input().props.editable).toBe(false);
    await act(async () => { complete({error: 'Retry'}); await save; });
    expect(input().props.editable).toBe(true);
    expect(input().props.value).toBe('Changed');
    await act(async () => modal().props.onRequestClose());
    expect(card().playing).toBe(true);
  } finally { await act(async () => screen.unmount()); }
});
