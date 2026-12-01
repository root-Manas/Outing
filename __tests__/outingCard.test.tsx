import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { OutingsScreen } from '../src/pages/outings/OutingsScreen.tsx';
import { shareContent } from '../src/features/people/shareContent.ts';
import { joinOrRsvpOuting } from '../src/features/outings/outingAttendance.ts';

jest.mock('../src/features/people/shareContent.ts', () => ({ shareContent: jest.fn() }));
const mockHomeCoordinates = jest.fn((): { latitude: number; longitude: number } | null => ({ latitude: 0, longitude: 0 }));
jest.mock('../src/features/outings/useHomeCoordinates.ts', () => ({ useHomeCoordinates: () => mockHomeCoordinates() }));
jest.mock('../src/features/outings/recommendationPreferences.ts', () => ({ useRecommendationPreferences: () => ({enabled:false, weights:{}}) }));
jest.mock('../src/features/outings/useInterestOutings.ts', () => ({ useInterestOutings: () => [] }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('react-native', () => ({
  View: 'View', Pressable: 'Pressable', RefreshControl: 'RefreshControl',
  FlatList: ({ data, renderItem, keyExtractor, ListEmptyComponent }: any) => data.length
    ? data.map((item: any) => jest.requireActual('react').cloneElement(renderItem({ item }), { key: keyExtractor(item) }))
    : ListEmptyComponent,
}));
jest.mock('../src/components/NeoCard.tsx', () => ({ NeoCard: 'Card' }));
jest.mock('../src/components/Header.tsx', () => ({ Header: ({ right }: any) => right }));
jest.mock('../src/components/feed/FeedGlyph.tsx', () => ({ FeedGlyph: 'FeedGlyph' }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/PlaceLink.tsx', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/features/activities/activityService.ts', () => ({ useActivityCatalog: () => [] }));
jest.mock('../src/features/outings/useOutingClock.ts', () => ({ useOutingClock: () => Date.now() }));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/features/outings/outingAttendance.ts', () => ({ joinOrRsvpOuting: jest.fn(), useOutingInvitations: () => new Set() }));
jest.mock('../src/store/appStore.ts', () => ({ useAppStore: (select: any) => select(mockState) }));

const mockState = {
  session: { user: { id: 'guest' } }, currentUserId: 2,
  outings: [{ id: 9, activity: 'walk', date: '2100-02-01', time: '15:00', title: 'Park walk',
    location: 'City park', venuePoint: { latitude: 0, longitude: 0.045 }, hostUserId: 'host', invitedUserIds: [], attendees: 1, max: 10, visibility: 'public', joinMode: 'host_review' }],
  outingParticipants: {}, groups: [], follows: [], groupMembers: {}, profile: { activities: [], latitude: 20, longitude: 70 },
};
it('opens details from the card title and sends a request directly from the join button', async () => {
  const navigate = jest.fn();
  (joinOrRsvpOuting as jest.Mock).mockResolvedValue('pending');
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<OutingsScreen navigation={{ navigate }} />); });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Create outing' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith('CreateOuting');
    navigate.mockClear();
    act(() => tree.root.findByProps({ accessibilityLabel: 'View Park walk' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith('OutingDetails', { outingId: 9 });
    expect(joinOrRsvpOuting).not.toHaveBeenCalled();
    act(() => tree.root.findByProps({ accessibilityLabel: 'Share outing: Park walk' }).props.onPress());
    expect(shareContent).toHaveBeenCalledWith('outing', 9, 'Park walk');
    expect(joinOrRsvpOuting).not.toHaveBeenCalled();
    const request = tree.root.findByProps({ children: 'Request to join' }).parent!;
    await act(async () => request.props.onPress());
    expect(joinOrRsvpOuting).toHaveBeenCalledWith(9,{ uid:'guest', userId:2, invited:false });
    expect(navigate).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => tree?.unmount());
  }
});

it('shows venue distance in All and For You with no date ribbon', async () => {
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<OutingsScreen navigation={{ navigate: jest.fn() }} />); });
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Any date' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ children: '5 km away' }).length).toBeGreaterThan(0);
    act(() => tree.root.findByProps({ children: 'For You' }).parent!.props.onPress());
    expect(tree.root.findAllByProps({ children: '5 km away' }).length).toBeGreaterThan(0);
    mockHomeCoordinates.mockReturnValueOnce(null);
    act(() => tree.update(<OutingsScreen navigation={{ navigate: jest.fn() }} />));
    expect(tree.root.findAllByProps({ children: 'Distance unavailable' })).toHaveLength(0);
    expect(tree.root.findAll(node => typeof node.props.children === 'string' && node.props.children.endsWith('km from your saved location')).length).toBeGreaterThan(0);
  } finally {
    await act(async () => tree?.unmount());
  }
});
