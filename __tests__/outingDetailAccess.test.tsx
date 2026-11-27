import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { OutingDetailsScreen } from '../src/screens/details/OutingDetailsScreen';
import type { ParticipantStatus } from '../src/store/appStore';
import { joinOuting, leaveOuting } from '../src/services/outingAttendance';
import { supabase } from '../src/services/supabaseClient';

jest.mock('react-native', () => ({
  Pressable: 'Pressable', View: 'View', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', Image: 'Image',
  Modal: ({ visible, children }: any) => visible ? children : null,
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
}));
jest.mock('../src/components/PlaceLink', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/components/OutingVenueInput', () => ({ OutingVenueInput: 'OutingVenueInput' }));
jest.mock('../src/components/NeoBtn', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/Header', () => ({ Header: 'Header' }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path' }));
jest.mock('../src/components/Wordmark', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/theme/ThemeContext', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/services/useOutingOccupancy', () => ({ useOutingOccupancy: () => {} }));
jest.mock('../src/services/useOutingClock', () => ({ useOutingClock: () => Date.now() }));
jest.mock('../src/services/useOutingViewInterest', () => ({ useOutingViewInterest: jest.fn() }));
jest.mock('../src/services/outingAttendance', () => ({ useOutingInvitations: () => new Set(), joinOuting: jest.fn(), leaveOuting: jest.fn() }));
jest.mock('../src/services/activityService', () => ({ useActivityCatalog: () => [] }));
jest.mock('../src/services/supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/store/appStore', () => ({
  normalizeMediaUrl: (url?: string) => url || '',
  useAppStore: Object.assign((selector: (state: typeof mockState) => unknown) => selector(mockState), { getState: () => mockState }),
}));

const mockOuting = { id: 5, title: 'Walk', date: '2100-01-01', time: '10:00', activity: 'walk', groupId: 44, location: 'Park', visibility: 'public', joinMode: 'host_review', max: 3, attendees: 2, invitedUserIds: [], createdBy: 1, hostUserId: 'host', outingDetails: '' };
const mockState = {
  session: { user: { id: 'guest' } }, currentUserId: 1, currentUserUid: 'guest', profile: {},
  outings: [mockOuting], outingParticipants: {} as Record<number, Record<number, ParticipantStatus>>,
  chatGroups: [{ id: 12, backendGroupId: 44 }],
  syncBackendData: jest.fn().mockResolvedValue(undefined),
};
const rpc = supabase.rpc as jest.Mock;
let tree: ReactTestRenderer;
const nav = { goBack: jest.fn(), navigate: jest.fn() };
const button = (name: string) => tree.root.findByProps({ children: name }).props.onPress;
async function render() {
  await act(async () => { tree = create(<OutingDetailsScreen route={{ params: { outingId: 5 } }} navigation={nav} />); });
}
beforeEach(() => {
  jest.clearAllMocks();
  mockState.session.user.id = 'guest';
  mockState.outings = [mockOuting];
  mockState.outingParticipants = {};
});
afterEach(async () => { await act(async () => tree?.unmount()); });

it('shows the organizer photo from their public profile, with initials if the image fails', async () => {
  const uri = 'https://example.test/avatar.jpg';
  rpc.mockResolvedValueOnce({ data: [{ name: 'Ada Lin', avatar_url: uri }] });
  await render();
  expect(rpc).toHaveBeenCalledWith('get_user_profile_public_v1', { p_user_id: 'host' });
  const image = tree.root.findByType('Image' as any);
  expect(image.props.source).toEqual({ uri });
  act(() => image.props.onError());
  expect(tree.root.findByProps({ children: 'AL' })).toBeTruthy();
  expect(tree.root.findByProps({ children: 'Location' })).toBeTruthy();
});

it('sends a host-approval request with one tap', async () => {
  (joinOuting as jest.Mock).mockResolvedValue('pending');
  await render();
  await act(async () => { await button('Request to join')(); });
  expect(joinOuting).toHaveBeenCalledWith(5);
  expect(tree.root.findAllByProps({ children: 'Request sent to the host.' })).toHaveLength(0);
});
it('still explains when the last spot is taken before joining', async () => {
  (joinOuting as jest.Mock).mockResolvedValue('full');
  await render();
  await act(async () => { await button('Request to join')(); });
  expect(tree.root.findByProps({ children: 'This outing is currently full.' })).toBeTruthy();
});
it('lets a guest decline a full private invitation and closes its detail', async () => {
  mockState.outings = [{ ...mockOuting, visibility: 'private', attendees: 3 }];
  mockState.outingParticipants = { 5: { 1: 'invited' } };
  (leaveOuting as jest.Mock).mockResolvedValue('left');
  await render();
  const decline = tree.root.findByProps({ children: 'Decline invitation' }).parent!;
  act(() => decline.props.onPress());
  const confirm = tree.root.findAllByType('NeoBtn' as any).find(n => n.props.children === 'Decline invitation')!;
  await act(async () => { await confirm.props.onPress(); });
  expect(leaveOuting).toHaveBeenCalledWith(5);
  expect(nav.goBack).toHaveBeenCalledTimes(1);
});
it('loads host requests again after an error and approves a request', async () => {
  mockState.session.user.id = 'host';
  rpc.mockResolvedValueOnce({ error: 'offline' }).mockResolvedValueOnce({ data: [{ user_id: 'guest', display_name: 'Ada' }] }).mockResolvedValueOnce({ data: 'confirmed' });
  await render();
  await act(async () => tree.root.findByProps({ children: 'Retry loading requests' }).parent!.props.onPress());
  await act(async () => { await button('Approve')(); });
  expect(rpc).toHaveBeenLastCalledWith('change_outing_attendance_v1', { p_outing: 5, p_member: 'guest', p_approve: true });
  expect(tree.root.findAllByProps({ children: 'Approve' })).toHaveLength(0);
});

it('opens the actual group thread for a confirmed guest', async () => {
  mockState.outingParticipants = { 5: { 1: 'confirmed' } };
  await render();
  await act(async () => tree.root.findByProps({ accessibilityLabel: 'Open group chat' }).props.onPress());
  expect(nav.navigate).toHaveBeenCalledWith('ChatThread', { groupId: 12 });
});
