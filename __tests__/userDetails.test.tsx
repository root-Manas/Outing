import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { UserDetailsScreen } from '../src/pages/profile/UserDetailsScreen.tsx';

jest.mock('react-native', () => ({ View: 'View', ScrollView: 'ScrollView', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', Modal: 'Modal' }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));
jest.mock('../src/components/Header.tsx', () => ({ Header: 'Header' }));
jest.mock('../src/components/Wordmark.tsx', () => ({ Sans: 'Sans', Syne: 'Syne' }));
jest.mock('../src/components/NeoBtn.tsx', () => ({ NeoBtn: 'NeoBtn' }));
jest.mock('../src/components/Tags.tsx', () => ({ ActTag: 'ActTag' }));
jest.mock('../src/components/CustomPrompt.tsx', () => ({ CustomPrompt: 'CustomPrompt' }));
jest.mock('../src/lib/supabaseClient.ts', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('../src/store/appStore.ts', () => ({
  useAppStore: (selector: (state: typeof mockState) => unknown) => selector(mockState),
  stableUserIdFromUuid: () => 2,
}));

const mockRpc = jest.fn();
const mockState = {
  session: { user: { id: 'viewer-a' } }, currentUserId: 1, profile: {},
  blockedUsers: [] as number[], profileVisibility: {}, getFollowState: () => 'follow', isFriend: () => false, canMessageUser: () => true,
};

it('isolates profile results by route and viewer and lets a failed request retry', async () => {
  const first = '6c398a7f-b01e-49cd-a520-0af5dc8fc004';
  const second = '924add56-98c6-4227-b39a-e687c7b4c1d0';
  const screen = (userUid: string) => <UserDetailsScreen route={{ params: { userUid } }} navigation={{}} />;
  let renderer!: ReactTestRenderer;
  const visibleText = () => renderer.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children)
    .join(' ');
  mockRpc.mockResolvedValueOnce({ data: [{ name: 'Member One' }] });
  await act(async () => { renderer = create(screen(first)); });
  expect(visibleText()).toContain('Member One');

  mockRpc.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { renderer.update(screen(second)); });
  expect(visibleText()).not.toContain('Member One');
  expect(visibleText()).toContain('Could not load this profile');
  mockRpc.mockResolvedValueOnce({ data: [{ name: 'Member Two' }] });
  const retry = renderer.root.findByProps({ children: 'Retry' });
  await act(async () => { retry.props.onPress(); });
  expect(visibleText()).toContain('Member Two');
  expect(renderer.root.findAllByProps({children:'ME'}).length).toBeGreaterThan(0);

  mockState.session = { user: { id: 'viewer-b' } };
  mockRpc.mockResolvedValueOnce({ data: [] });
  await act(async () => { renderer.update(screen(first)); });
  expect(visibleText()).toContain('Profile unavailable');
  expect(mockRpc).toHaveBeenCalledTimes(4);
  await act(async () => { renderer.unmount(); });
});
