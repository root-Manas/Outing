import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { OutingVenueInput } from '../src/components/outings/OutingVenueInput.tsx';
import { OutingCalendar } from '../src/components/outings/OutingCalendar.tsx';
import { CreateOutingScreen } from '../src/pages/outings/CreateOutingScreen.tsx';

const mockSearchVenue = jest.fn();
jest.mock('react-native', () => ({ NativeModules: { OutingVenueSearch: { search: (q: string) => mockSearchVenue(q) } }, View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', ScrollView: 'ScrollView',
  StyleSheet: { create: (styles: object) => styles, hairlineWidth: 1 }, Keyboard: { dismiss: jest.fn() }, BackHandler: { addEventListener: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/Header.tsx', () => ({ Header: 'Header' }));
jest.mock('../src/components/NeoBtn.tsx', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/CustomPrompt.tsx', () => ({ CustomPrompt: 'CustomPrompt' }));
jest.mock('../src/components/ActivityBubblePicker.tsx', () => ({ ActivityBubblePicker: 'Picker' }));
jest.mock('../src/features/people/usePeopleSearch.ts', () => ({ usePeopleSearch: () => ({ peopleResults: [] }) }));
jest.mock('../src/features/people/usePeopleSuggestions', () => ({
  usePeopleSuggestions: () => ({ people: [{ id: '00112233-4455-4677-8899-aabbccddeeff', name: 'Guest' }] }),
}));
jest.mock('../src/features/activities/activityService.ts', () => ({ useActivityCatalog: () => [], resolveActivityIds: async () => ['coffee'] }));
const mockRequestLocationPermissionOS = jest.fn().mockResolvedValue('granted');
const mockGetCurrentCoordinates = jest.fn().mockResolvedValue({ latitude: 18.510123, longitude: 73.810123 });
jest.mock('../src/features/outings/locationService.ts', () => ({
  requestLocationPermissionOS: () => mockRequestLocationPermissionOS(),
  getCurrentCoordinates: () => mockGetCurrentCoordinates(),
}));
const mockRpc = jest.fn().mockResolvedValue({ data: { outing_id: 34 }, error: null });
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('../src/store/appStore.ts', () => ({ useAppStore: (select: (s: object) => unknown) => select({ groups: [], groupMembers: {}, session: { user: { id: 'host-id' } }, syncBackendData: async () => {} }) }));

it('can browse across years without changing the outing date until a valid day is tapped', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 10) });
  let screen!: ReactTestRenderer;
  const onChange = jest.fn();
  try {
    await act(async () => { screen = create(<OutingCalendar date={new Date(2026, 11, 31, 18, 45)} onChange={onChange} />); });
    expect(screen.root.findByProps({ accessibilityLabel: 'Previous month' }).props.disabled).toBe(true);
    expect(screen.root.findByProps({ accessibilityLabel: new Date(2026,11,30).toDateString() }).props.disabled).toBe(true);
    await act(async () => screen.root.findByProps({ accessibilityLabel: 'Next month' }).props.onPress());
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => screen.root.findByProps({ accessibilityLabel: new Date(2027,0,3).toDateString() }).props.onPress());
    expect(onChange).toHaveBeenCalledWith(new Date(2027,0,3,18,45));
    for (let i = 0; i < 5; i++) await act(async () => screen.root.findByProps({ accessibilityLabel: 'Next month' }).props.onPress());
    expect(screen.root.findByProps({ accessibilityLabel: 'Next month' }).props.disabled).toBe(true);
  } finally { await act(async () => screen?.unmount()); jest.useRealTimers(); }
});

it('validates the details inline and keeps draft fields when returning to an earlier step', async () => {
  let screen!: ReactTestRenderer;
  await act(async () => { screen = create(<CreateOutingScreen navigation={{ goBack: jest.fn() }} />); });
  const pressNext = () => screen.root.findByType('NeoBtn' as any).props.onPress();
  await act(async () => pressNext());
  expect(screen.root.findByProps({ accessibilityLiveRegion: 'polite' })).toBeTruthy();
  const title = () => screen.root.findByProps({ placeholder: 'e.g. Sunday Morning Run' });
  const description = () => screen.root.findByProps({ accessibilityLabel: 'Outing description' });
  const groupName = () => screen.root.findByProps({ accessibilityLabel: 'Group chat name' });
  await act(async () => description().props.onChangeText('Meet at the east gate.'));
  await act(async () => groupName().props.onChangeText('Park walkers'));
  await act(async () => title().props.onChangeText('Evening walk'));
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Address or Google Maps link' }).props.onChangeText('River Park @ 18.51012, 73.81012'));
  expect(screen.root.findAllByProps({ children: 'Morning' })).toHaveLength(0);
  expect(screen.root.findAllByProps({ accessibilityLabel: 'Set time to 9:00' })).toHaveLength(0);
  expect(screen.root.findByType(OutingCalendar)).toBeTruthy();
  await act(async () => pressNext());
  expect(screen.root.findByType('NeoBtn' as any).props.children).toBe('Publish outing');
  expect(screen.root.findAllByProps({ children: 'Outing Preview' })).toHaveLength(0);
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Create' }).props.onPress());
  expect(title().props.value).toBe('Evening walk');
  expect(description().props.value).toBe('Meet at the east gate.');
  expect(groupName().props.value).toBe('Park walkers');
  expect(screen.root.findByProps({ accessibilityLabel: 'Address or Google Maps link' }).props.value).toBe('River Park');
  await act(async () => screen.unmount());
});

it('pins the host-selected venue so distance can be shown on outing cards', async () => {
  let screen!: ReactTestRenderer;
  try {
    await act(async () => { screen = create(<CreateOutingScreen navigation={{ goBack: jest.fn() }} />); });
    await act(async () => screen.root.findByProps({ accessibilityLabel: 'Address or Google Maps link' }).props.onChangeText('River Park'));
    await act(async () => screen.root.findByProps({ accessibilityLabel: 'Use current location for venue' }).props.onPress());
    expect(mockRequestLocationPermissionOS).toHaveBeenCalledTimes(1);
    expect(mockGetCurrentCoordinates).toHaveBeenCalledTimes(1);
    expect(screen.root.findByType(OutingVenueInput).props.value).toBe('River Park @ 18.51012, 73.81012');
    expect(screen.root.findByProps({ accessibilityLabel: 'Address or Google Maps link' }).props.value).toBe('River Park');
  } finally { await act(async () => screen?.unmount()); }
});

it.each(['Open', 'Host Approval'])('publishes %s directly from Access and keeps Private unavailable', async mode => {
  mockRpc.mockClear();
  const replace = jest.fn();
  let screen!: ReactTestRenderer;
  await act(async () => { screen = create(<CreateOutingScreen navigation={{ replace }} />); });
  const location = mode === 'Open' ? '10 River Road, Pune' : 'https://maps.app.goo.gl/ABC123';
  const next = () => screen.root.findByType('NeoBtn' as any).props.onPress();
  const accessRow = (name: string) => screen.root.find(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel.startsWith(name + '.'));
  await act(async () => screen.root.findByProps({ placeholder: 'e.g. Sunday Morning Run' }).props.onChangeText('Evening walk'));
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Address or Google Maps link' }).props.onChangeText(location));
  await act(async () => next());
  expect(accessRow('Private').props.accessibilityState.disabled).toBe(true);
  expect(accessRow('Private').props.onPress).toBeUndefined();
  await act(async () => accessRow('Host Approval').props.onPress());
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Invite people or groups' }).props.onPress());
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Invite Guest' }).props.onPress());
  expect(screen.root.findByProps({ accessibilityLabel: 'Remove Guest' })).toBeTruthy();
  if (mode === 'Open') await act(async () => accessRow('Open').props.onPress());
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Custom capacity' }).props.onChangeText('1'));
  await act(async () => next());
  expect(mockRpc).not.toHaveBeenCalled();
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Custom capacity' }).props.onChangeText('75'));
  await act(async () => next());
  expect(mockRpc).toHaveBeenCalledWith('create_outing_v2', expect.objectContaining({
    p_location: location, p_private: false, p_join_mode: mode === 'Open' ? 'instant' : 'host_review', p_capacity: 75,
    p_people: mode === 'Open' ? [] : ['00112233-4455-4677-8899-aabbccddeeff'], p_groups: [],
  }));
  expect(replace).toHaveBeenCalledWith('SharedItem', { kind: 'outing', id: 34 });
  await act(async () => screen.unmount());
});

it('asks the host to confirm an ambiguous address before accepting its coordinates', async () => {
  mockSearchVenue.mockResolvedValue([{ label: 'River Park, Pune', latitude: 18.51, longitude: 73.81 }]);
  let screen!: ReactTestRenderer;
  try {
    await act(async () => { screen = create(<CreateOutingScreen navigation={{ goBack: jest.fn() }} />); });
    const input = () => screen.root.findByProps({ accessibilityLabel: 'Address or Google Maps link' });
    await act(async () => input().props.onChangeText('River Park'));
    await act(async () => screen.root.findByProps({ children: 'Find venue pin' }).parent!.props.onPress());
    expect(input().props.value).toBe('River Park');
    await act(async () => screen.root.findByProps({ children: 'River Park, Pune' }).parent!.props.onPress());
    expect(input().props.value).toBe('River Park, Pune');
  } finally { await act(async () => screen?.unmount()); }
});
