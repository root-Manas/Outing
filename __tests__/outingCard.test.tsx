import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { OutingsScreen } from '../src/screens/OutingsScreen';
import { shareContent } from '../src/services/shareContent';
import { joinOuting } from '../src/services/outingAttendance';

jest.mock('../src/services/shareContent', () => ({ shareContent: jest.fn() }));
jest.mock('../src/services/recommendationPreferences', () => ({ useRecommendationPreferences: () => ({enabled:false, weights:{}}) }));
jest.mock('../src/services/useInterestOutings', () => ({ useInterestOutings: () => [] }));
const mockDayPage = jest.fn((_owner: string, _day: string, _enabled: boolean) => ({}));
jest.mock('../src/services/useDayOutings', () => ({ useDayOutings: (...args: [string, string, boolean]) => mockDayPage(...args) }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('react-native', () => ({
  View: 'View', Pressable: 'Pressable', RefreshControl: 'RefreshControl',
  FlatList: ({ data, renderItem, keyExtractor, ListEmptyComponent }: any) => data.length
    ? data.map((item: any) => jest.requireActual('react').cloneElement(renderItem({ item }), { key: keyExtractor(item) }))
    : ListEmptyComponent,
}));
jest.mock('../src/components/NeoCard', () => ({ NeoCard: 'Card' }));
jest.mock('../src/components/Header', () => ({ Header: ({ right }: any) => right }));
jest.mock('../src/components/FeedGlyph', () => ({ FeedGlyph: 'FeedGlyph' }));
jest.mock('../src/components/Wordmark', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/PlaceLink', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/theme/ThemeContext', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/services/activityService', () => ({ useActivityCatalog: () => [] }));
jest.mock('../src/services/useOutingClock', () => ({ useOutingClock: () => Date.now() }));
jest.mock('../src/services/supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/services/outingAttendance', () => ({ joinOuting: jest.fn(), useOutingInvitations: () => new Set() }));
jest.mock('../src/store/appStore', () => ({ useAppStore: (select: any) => select(mockState) }));

const mockState = {
  session: { user: { id: 'guest' } }, currentUserId: 2,
  outings: [{ id: 9, activity: 'walk', date: '2100-02-01', time: '15:00', title: 'Park walk',
    location: 'City park', hostUserId: 'host', invitedUserIds: [], attendees: 1, max: 10, visibility: 'public', joinMode: 'host_review' }],
  outingParticipants: {}, groups: [], follows: [], groupMembers: {}, profile: { activities: [] },
};
it('opens details from the card title and sends a request directly from the join button', async () => {
  const navigate = jest.fn();
  (joinOuting as jest.Mock).mockResolvedValue('pending');
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<OutingsScreen navigation={{ navigate }} />); });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Create outing' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith('CreateOuting');
    navigate.mockClear();
    act(() => tree.root.findByProps({ accessibilityLabel: 'View Park walk' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith('OutingDetails', { outingId: 9 });
    expect(joinOuting).not.toHaveBeenCalled();
    act(() => tree.root.findByProps({ accessibilityLabel: 'Share outing: Park walk' }).props.onPress());
    expect(shareContent).toHaveBeenCalledWith('outing', 9, 'Park walk');
    expect(joinOuting).not.toHaveBeenCalled();
    const request = tree.root.findByProps({ children: 'Request to join' }).parent!;
    await act(async () => request.props.onPress());
    expect(joinOuting).toHaveBeenCalledWith(9);
    expect(navigate).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => tree?.unmount());
  }
});

it('jumps between local months and keeps date discovery scoped to the selected day', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 12) });
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<OutingsScreen navigation={{ navigate: jest.fn() }} />); });
    const today = tree.root.findByProps({ accessibilityLabel: 'WED, 30 Dec 2026' });
    expect(today.props.accessibilityState.selected).toBe(false);
    await act(async () => today.props.onPress());
    expect(mockDayPage).toHaveBeenLastCalledWith('guest', '2026-12-30', true);
    expect(tree.root.findByProps({ accessibilityLabel: 'Previous month' }).props.disabled).toBe(true);
    await act(async () => tree.root.findByProps({ accessibilityLabel: 'Next month' }).props.onPress());
    expect(mockDayPage).toHaveBeenLastCalledWith('guest', '2027-01-01', true);
    await act(async () => tree.root.findByProps({ accessibilityLabel: 'Previous month' }).props.onPress());
    expect(mockDayPage).toHaveBeenLastCalledWith('guest', '2026-12-30', true);
  } finally {
    await act(async () => tree?.unmount());
    jest.useRealTimers();
  }
});
