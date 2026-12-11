import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { OutingDetailsScreen } from '../src/pages/outings/OutingDetailsScreen.tsx';
import type { ParticipantStatus } from '../src/store/appStore.ts';
import { joinOrRsvpOuting } from '../src/features/outings/outingAttendance.ts';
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
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn() }));
jest.mock('../src/features/media/uploadService.ts', () => ({ uploadMedia: jest.fn() }));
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

it('sends a host-approval request with one tap', async () => {
  (joinOrRsvpOuting as jest.Mock).mockResolvedValue('pending');
  await render();
  await act(async () => { await button('Request to join')(); });
  expect(joinOrRsvpOuting).toHaveBeenCalledWith(5,{ uid:'guest', userId:1, invited:false });
  expect(tree.root.findAllByProps({ children: 'Request sent to the host.' })).toHaveLength(0);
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
