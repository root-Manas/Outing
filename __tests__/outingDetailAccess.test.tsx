import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { OutingDetailsScreen } from '../src/pages/outings/OutingDetailsScreen.tsx';
import type { ParticipantStatus } from '../src/store/appStore.ts';
import { joinOrRsvpOuting, leaveOuting } from '../src/features/outings/outingAttendance.ts';
import { supabase } from '../src/lib/supabaseClient.ts';

jest.mock('../src/features/outings/useOutingSocialProof.ts', () => ({
  ...jest.requireActual('../src/features/outings/useOutingSocialProof.ts'),
  useOutingSocialProof: () => new Map(),
}));
jest.mock('react-native', () => ({
  Pressable: 'Pressable', View: 'View', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', Image: 'Image',
  Modal: ({ visible, children }: any) => visible ? children : null,
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
}));
jest.mock('../src/components/PlaceLink.tsx', () => ({ PlaceLink: 'PlaceLink' }));
jest.mock('../src/components/outings/OutingVenueInput.tsx', () => ({ OutingVenueInput: 'OutingVenueInput' }));
jest.mock('../src/components/NeoBtn.tsx', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/Header.tsx', () => ({ Header: 'Header' }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path' }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/features/outings/useOutingOccupancy.ts', () => ({ useOutingOccupancy: () => {} }));
jest.mock('../src/features/outings/useOutingClock.ts', () => ({ useOutingClock: () => Date.now() }));
jest.mock('../src/features/outings/useOutingViewInterest.ts', () => ({ useOutingViewInterest: jest.fn() }));
jest.mock('../src/features/outings/outingAttendance.ts', () => ({ ...jest.requireActual('../src/features/outings/outingAttendance.ts'), useOutingInvitations: () => new Set(), joinOrRsvpOuting: jest.fn(), leaveOuting: jest.fn() }));
jest.mock('../src/features/activities/activityService.ts', () => ({ useActivityCatalog: () => [] }));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../src/store/appStore.ts', () => ({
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
const nav = { goBack: jest.fn(), navigate: jest.fn(), push: jest.fn() };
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
  (joinOrRsvpOuting as jest.Mock).mockResolvedValue('pending');
  await render();
  await act(async () => { await button('Request to join')(); });
  expect(joinOrRsvpOuting).toHaveBeenCalledWith(5,{ uid:'guest', userId:1, invited:false });
  expect(tree.root.findAllByProps({ children: 'Request sent to the host.' })).toHaveLength(0);
});
it('still explains when the last spot is taken before joining', async () => {
  (joinOrRsvpOuting as jest.Mock).mockResolvedValue('full');
  await render();
  await act(async () => { await button('Request to join')(); });
  expect(tree.root.findByProps({ children: 'This outing is currently full.' })).toBeTruthy();
});
it('lets a guest decline a full private invitation and closes its detail', async () => {
  mockState.outings = [{ ...mockOuting, visibility: 'private', attendees: 3 }];
  mockState.outingParticipants = { 5: { 1: 'invited' } };
  (leaveOuting as jest.Mock).mockResolvedValue('left');
  await render();
  const decline = tree.root.findByProps({ children: 'Decline invitation' });
  act(() => decline.props.onPress());
  const confirm = tree.root.findAllByType('NeoBtn' as any).filter(n => n.props.children === 'Decline invitation').pop()!;
  await act(async () => { await confirm.props.onPress(); });
  expect(leaveOuting).toHaveBeenCalledWith(5, undefined);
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

it('saves an edited address without geocoder availability and reopens the persisted link', async () => {
  mockState.session.user.id = 'host';
  const venue = 'https://maps.app.goo.gl/RiverPark42';
  mockState.outings = [{ ...mockOuting, title: 'Weekend walk', location: 'Old gate @ 18.52, 73.85' }];
  rpc.mockImplementation(async (name: string, args: { p_location: string }) => {
    if (name === 'edit_outing_v1') mockState.outings = [{ ...mockState.outings[0], location: args.p_location }];
    return { data: [], error: null };
  });
  await render();
  await act(async () => tree.root.findByProps({ accessibilityLabel: 'Edit outing' }).props.onPress());
  await act(async () => tree.root.findByType('OutingVenueInput' as any).props.onChange(venue));
  await act(async () => button('Save Changes')());
  expect(rpc).toHaveBeenCalledWith('edit_outing_v1', expect.objectContaining({ p_location: venue }));
  await act(async () => tree.root.findByProps({ accessibilityLabel: 'Edit outing' }).props.onPress());
  expect(tree.root.findByType('OutingVenueInput' as any).props.value).toBe(venue);
});

it('requires a reason and leaves without sending the host a message by default', async () => {
  mockState.outingParticipants = { 5: { 1: 'confirmed' } };
  (leaveOuting as jest.Mock).mockResolvedValue('left');
  await render();
  act(() => button('Leave outing')());
  const submit = () => tree.root.findAllByType('NeoBtn' as any).filter(node => node.props.children === 'Leave outing').pop()!;
  expect(submit().props.disabled).toBe(true);
  act(() => tree.root.findByProps({accessibilityLabel:'Reason for leaving'}).props.onChangeText('Schedule conflict'));
  await act(async () => submit().props.onPress());
  expect(leaveOuting).toHaveBeenCalledWith(5,'Schedule conflict');
  expect(nav.navigate).not.toHaveBeenCalled();
});

it('opens a private draft conversation only when the departing member chooses it', async () => {
  const host = '20000000-0000-4000-8000-000000000001';
  mockState.outings = [{...mockOuting,hostUserId:host}];
  mockState.outingParticipants = { 5: { 1: 'confirmed' } };
  (leaveOuting as jest.Mock).mockResolvedValue('left');
  await render();
  act(() => button('Leave outing')());
  act(() => tree.root.findByProps({ accessibilityLabel:'Reason for leaving' }).props.onChangeText('Schedule conflict'));
  act(() => tree.root.findByProps({ accessibilityRole:'checkbox' }).props.onPress());
  await act(async () => tree.root.findAllByType('NeoBtn' as any).filter(node => node.props.children === 'Leave outing').pop()!.props.onPress());
  expect(nav.navigate).toHaveBeenCalledWith('ChatThread',{userUid:host,draft:'I left Walk. Schedule conflict'});
});

it('keeps the roster hidden from pending members and loads it on demand for approved members', async () => {
  mockState.outingParticipants = {5:{1:'pending'}};
  await render();
  expect(tree.root.findAllByProps({ children: "Who's going" })).toHaveLength(0);
  mockState.outingParticipants = {5:{1:'confirmed'}};
  await render();
  rpc.mockResolvedValueOnce({ data: [{ user_id:'member', display_name:'Ada', avatar_url:null }] });
  await act(async () => tree.root.findByProps({children:"Who's going"}).parent!.props.onPress());
  expect(rpc).toHaveBeenCalledWith('get_outing_roster_v1',{p_outing:5,p_after:null});
  expect(tree.root.findByProps({children:'Ada'})).toBeTruthy();
});

it('loads same-place outings after layout and opens a fresh detail on the stack', async () => {
  mockState.outings = [{ ...mockOuting, location: 'Park @ 18.51, 73.83' }];
  rpc.mockImplementation(async (name: string) => ({ data: name === 'get_related_place_outings_v1'
    ? [{ id: 78, title: 'River sketching', start_time: '2100-01-05T14:30:00Z' }] : [] }));
  await render();
  expect(rpc).not.toHaveBeenCalledWith('get_related_place_outings_v1', expect.anything());
  await act(async () => tree.root.findByType('ScrollView' as any).props.onLayout());
  expect(rpc).toHaveBeenCalledWith('get_related_place_outings_v1', { p_outing: 5 });
  expect(tree.root.findByProps({ children: 'More outings here' })).toBeTruthy();
  const row = tree.root.findAllByType('Pressable' as any).find(n => n.props.accessibilityLabel?.startsWith('River sketching,'));
  act(() => row!.props.onPress());
  expect(nav.push).toHaveBeenCalledWith('SharedItem', { kind: 'outing', id: 78 });
});

it('discards stale place results after switching viewer and hides unavailable RPCs', async () => {
  mockState.outings = [{ ...mockOuting, location: 'Park @ 18.51, 73.83' }];
  let finish!: (value: unknown) => void;
  const old = new Promise(resolve => { finish = resolve; });
  rpc.mockImplementation(async (name: string) => name !== 'get_related_place_outings_v1' ? { data: [] }
    : mockState.session.user.id === 'guest' ? old : { error: { code: 'PGRST202' } });
  await render();
  await act(async () => tree.root.findByType('ScrollView' as any).props.onLayout());
  mockState.session.user.id = 'other';
  await act(async () => tree.update(<OutingDetailsScreen route={{ params: { outingId: 5 } }} navigation={nav} />));
  await act(async () => finish({ data: [{ id: 9, title: 'Old result', start_time: '2100-01-02T12:00:00Z' }] }));
  expect(tree.root.findAllByProps({ children: 'More outings here' })).toHaveLength(0);
});

it('skips place discovery for an unresolved venue', async () => {
  await render();
  await act(async () => tree.root.findByType('ScrollView' as any).props.onLayout());
  expect(rpc).not.toHaveBeenCalledWith('get_related_place_outings_v1', expect.anything());
});
