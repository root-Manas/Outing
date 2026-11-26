import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { OutingCalendar } from '../src/components/OutingCalendar';
import { CreateOutingScreen } from '../src/screens/CreateOutingScreen';

jest.mock('react-native', () => ({ View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', ScrollView: 'ScrollView',
  Keyboard: { dismiss: jest.fn() }, BackHandler: { addEventListener: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../src/theme/ThemeContext', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/components/Wordmark', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/Header', () => ({ Header: 'Header' }));
jest.mock('../src/components/NeoBtn', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/OutingVenueInput', () => ({ OutingVenueInput: 'Venue' }));
jest.mock('../src/components/CustomPrompt', () => ({ CustomPrompt: 'CustomPrompt' }));
jest.mock('../src/components/ActivityBubblePicker', () => ({ ActivityBubblePicker: 'Picker' }));
jest.mock('../src/services/usePeopleSearch', () => ({ usePeopleSearch: () => ({ peopleResults: [] }) }));
jest.mock('../src/services/activityService', () => ({ useActivityCatalog: () => [] }));
jest.mock('../src/services/supabaseClient', () => ({}));
jest.mock('../src/store/appStore', () => ({ useAppStore: (select: (s: object) => unknown) => select({ groups: [], groupMembers: {} }) }));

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
  await act(async () => title().props.onChangeText('Evening walk'));
  await act(async () => screen.root.findByType('Venue' as any).props.onChange('River Park'));
  await act(async () => pressNext());
  expect(screen.root.findByType(OutingCalendar)).toBeTruthy();
  await act(async () => screen.root.findByProps({ accessibilityLabel: 'Details' }).props.onPress());
  expect(title().props.value).toBe('Evening walk');
  expect(screen.root.findByType('Venue' as any).props.value).toBe('River Park');
  await act(async () => screen.unmount());
});
