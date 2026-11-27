import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { SearchOverlayScreen } from '../src/screens/SearchOverlayScreen';
import { supabase } from '../src/services/supabaseClient';

jest.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Image: 'Image',
  FlatList: ({
    data,
    renderItem,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
  }: any) => [
    ListHeaderComponent,
    ...(data.length
      ? data.map((item: any) => renderItem({ item }))
      : [ListEmptyComponent]),
    ListFooterComponent,
  ],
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
jest.mock('../src/components/ActivityBubblePicker', () => ({
  ActivityBubblePicker: 'ActivityPicker',
}));
jest.mock('../src/components/Wordmark', () => ({ Syne: 'Syne', Sans: 'Sans' }));
jest.mock('../src/components/PlaceLink', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/theme/ThemeContext', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/services/activityService', () => ({
  useActivityCatalog: () => mockCatalog,
}));
jest.mock('../src/services/useOutingClock', () => ({
  useOutingClock: () => Date.now(),
}));
jest.mock('../src/store/appStore', () => ({
  useAppStore: (select: any) => select(mockState),
  normalizeMediaUrl: (url: string | undefined) => url || '',
}));
jest.mock('../src/services/supabaseClient', () => ({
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
it('uses an account photo, falls back to initials on image error, and opens the correct user', async () => {
  rpc.mockResolvedValue({
    data: [
      {
        id: 'ada',
        name: 'Ada Lovelace',
        username: 'ada',
        city: 'Pune',
        avatar_url: 'https://media.example/ada.jpg',
      },
    ],
  });
  await mount();
  await tap('People');
  await type('@ada');
  await tick();
  const photo = tree.root.findByType('Image' as any);
  expect(photo.props.source.uri).toBe('https://media.example/ada.jpg');
  await act(async () => photo.props.onError());
  expect(tree.root.findByProps({ children: 'AL' })).toBeDefined();
  await tap('Open Ada Lovelace');
  expect(nav.navigate).toHaveBeenCalledWith('UserDetails', { userUid: 'ada' });
});
it('discards an old search response after the query changes', async () => {
  let finish!: (r: any) => void;
  rpc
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
