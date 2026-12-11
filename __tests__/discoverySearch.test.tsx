import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { SearchOverlayScreen } from '../src/pages/search/SearchOverlayScreen.tsx';
import { supabase } from '../src/lib/supabaseClient.ts';

jest.mock('../src/features/outings/useOutingSocialProof.ts', () => ({
  ...jest.requireActual('../src/features/outings/useOutingSocialProof.ts'),
  useOutingSocialProof: () => new Map(),
}));
jest.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Image: 'Image',
  FlatList: ({
    data,
    renderItem,
    keyExtractor,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
  }: any) => {
    const { createElement, Fragment } = require('react');
    return createElement(Fragment, null, ListHeaderComponent,
      data.length ? data.map((item: any, index: number) =>
        createElement(Fragment, {key:keyExtractor(item,index)}, renderItem({ item }))) : ListEmptyComponent,
      ListFooterComponent);
  },
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0 }),
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  Circle: 'Circle',
}));
jest.mock('../src/components/ActivityBubblePicker.tsx', () => ({
  ActivityBubblePicker: 'ActivityPicker',
}));
jest.mock('../src/components/Wordmark.tsx', () => ({ Syne: 'Syne', Sans: 'Sans' }));
jest.mock('../src/components/PlaceLink.tsx', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/features/activities/activityService.ts', () => ({
  useActivityCatalog: () => mockCatalog,
}));
jest.mock('../src/features/outings/useOutingClock.ts', () => ({
  useOutingClock: () => Date.now(),
}));
jest.mock('../src/store/appStore.ts', () => ({
  useAppStore: (select: any) => select(mockState),
  normalizeMediaUrl: (url: string | undefined) => url || '',
  stableUserIdFromUuid: (uid: string) => uid.length + 100,
}));
jest.mock('../src/lib/supabaseClient.ts', () => ({
  supabase: { rpc: jest.fn() },
}));

const mockCatalog = [
  { id: 'hiking', label: 'Hiking', category: 'Outdoors' },
  { id: 'coffee', label: 'Coffee', category: 'Social' },
];
const mockState = {
  session: { user: { id: 'viewer' } },
  currentUserId: 123,
  profile: { activities: ['hiking'] },
  outings: [],
  groups: [],
  outingParticipants: {},
  getFollowState: () => 'none' as const,
};
const rpc = supabase.rpc as jest.Mock;
const nav = { navigate: jest.fn() };
let tree: ReactTestRenderer;
async function mount() {
  await act(async () => {
    tree = create(<SearchOverlayScreen navigation={nav} />);
  });
}
async function tap(label: string) {
  await act(async () => {
    tree.root.findByProps({ accessibilityLabel: label }).props.onPress();
  });
}
async function type(value: string) {
  await act(async () => {
    tree.root
      .findByProps({ accessibilityLabel: 'Search Outing' })
      .props.onChangeText(value);
  });
}
async function tick() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(300);
  });
}
const row = (id: number) => ({
  id,
  title: 'Walk ' + id,
  activity_id: 'hiking',
  activity_label: 'Hiking',
  start_time: '2099-04-03T15:00:00Z',
  location_name: 'Ridge',
});
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  jest.useRealTimers();
});
it('browses the selected activity beyond the local cache and opens a later result', async () => {
  rpc
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: { people: [], search_required: false } })
    .mockResolvedValueOnce({
      data: Array.from({ length: 25 }, (_, i) => row(i + 1)),
    })
    .mockResolvedValueOnce({ data: [row(25)] });
  await mount();
  await tap('Hiking');
  await tick();
  expect(rpc).toHaveBeenCalledWith('search_outings_v1', {
    p_query: '',
    p_activity: 'hiking',
    p_after: null,
    p_after_id: null,
  });
  const more = tree.root.findByProps({ children: 'More outings' }).parent!;
  await act(async () => more.props.onPress());
  expect(rpc).toHaveBeenLastCalledWith(
    'search_outings_v1',
    expect.objectContaining({ p_after_id: 24 }),
  );
  await tap('Open Walk 25');
  expect(nav.navigate).toHaveBeenCalledWith('SharedItem', {
    kind: 'outing',
    id: 25,
  });
});
it('shows suggested people without typing and switches to name search above the directory threshold', async () => {
  rpc.mockResolvedValueOnce({ data: [] }).mockResolvedValue({ data: { people: [{ id: 'ada', name: 'Ada Hill' }], search_required: false } });
  await mount();
  expect(rpc).toHaveBeenCalledWith('discover_people_v1', { p_query: '' });
  await tap('Open Ada Hill');
  expect(nav.navigate).toHaveBeenCalledWith('UserDetails', { userUid: 'ada' });
  await tap('Groups');
  rpc.mockResolvedValueOnce({ data: [] }).mockResolvedValue({ data: { people: [], search_required: true } });
  await tap('People');
  expect(tree.root.findByProps({ children: 'Enter at least two characters of a name or username.' })).toBeDefined();
});
it('uses an account photo, falls back to initials on image error, and opens the correct user', async () => {
  rpc.mockResolvedValueOnce({ data: [] }).mockResolvedValue({
    data: { people: [
      {
        id: 'ada',
        name: 'Ada Grace Lovelace',
        username: 'ada',
        city: 'Pune',
        avatar_url: 'https://media.example/ada.jpg',
      },
    ], search_required: false },
  });
  await mount();
  await tap('People');
  await type('@ada');
  await tick();
  const photo = tree.root.findByType('Image' as any);
  expect(photo.props.source.uri).toBe('https://media.example/ada.jpg');
  await act(async () => photo.props.onError());
  expect(tree.root.findByProps({ children: 'AL' })).toBeDefined();
  await tap('Open Ada Grace Lovelace');
  expect(nav.navigate).toHaveBeenCalledWith('UserDetails', { userUid: 'ada' });
});
it('discards an old search response after the query changes', async () => {
  let finish!: (r: any) => void;
  rpc
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: { people: [], search_required: false } })
    .mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce({ data: [] });
  await mount();
  await tap('Outings');
  await type('Ridge');
  await tick();
  await type('Valley');
  await tick();
  await act(async () => finish({ data: [row(13)] }));
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'Open Walk 13' }),
  ).toHaveLength(0);
});

it('shows shared outings and opens the ranked profile by its server id', async () => {
  rpc.mockResolvedValue({data: [{user_id: 'peer', display_name: 'Riya', shared_outings: 2}]});
  await mount();
  expect(tree.root.findByProps({children: '2 outings together'})).toBeDefined();
  await tap('Open Riya');
  expect(nav.navigate).toHaveBeenCalledWith('UserDetails', {userUid: 'peer'});
  expect(rpc).not.toHaveBeenCalledWith('discover_people_v1', expect.anything());
});
