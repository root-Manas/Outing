import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PermissionGate } from '../src/components/PermissionGate.tsx';
import { requestCameraPermissionOS } from '../src/features/permissions/permissionService.ts';
import { invitePhoneContact } from '../src/features/people/contactInvitation.ts';
import { setPushEnabled } from '../src/features/notifications/pushRegistration.ts';

jest.mock('../src/theme/ThemeContext.tsx', () => ({useTheme: () => ({t:{}})}));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({bottom:0})}));
jest.mock('../src/components/NeoBtn.tsx', () => ({NeoBtn:'NeoBtn'}));
jest.mock('../src/components/Wordmark.tsx', () => ({Syne:'Syne',Sans:'Sans'}));
jest.mock('../src/features/permissions/permissionService.ts', () => ({requestCameraPermissionOS:jest.fn()}));
jest.mock('../src/features/people/contactInvitation.ts', () => ({invitePhoneContact:jest.fn()}));
jest.mock('../src/features/notifications/pushRegistration.ts', () => ({setPushEnabled:jest.fn()}));

test('signup only opens the explicitly chosen permission and allows continuing after a decline', async () => {
  let tree!: ReactTestRenderer;
  const close = jest.fn();
  await act(async () => { tree = create(<PermissionGate owner="owner" onClose={close} />); });
  expect(setPushEnabled).not.toHaveBeenCalled();
  expect(requestCameraPermissionOS).not.toHaveBeenCalled();
  expect(invitePhoneContact).not.toHaveBeenCalled();
  (requestCameraPermissionOS as jest.Mock).mockResolvedValue('denied');
  await act(async () => { tree.root.findByProps({accessibilityLabel:'Camera, Allow'}).props.onPress(); });
  expect(tree.root.findByProps({accessibilityLabel:'Camera, Off'}).props.disabled).toBe(true);
  await act(async () => { tree.root.findByProps({accessibilityLabel:'Notifications, Enable'}).props.onPress(); });
  expect(setPushEnabled).toHaveBeenCalledWith('owner',true);
  (invitePhoneContact as jest.Mock).mockResolvedValue(false);
  await act(async () => { tree.root.findByProps({accessibilityLabel:'Invite a friend, Choose'}).props.onPress(); });
  expect(invitePhoneContact).toHaveBeenCalledTimes(1);
  expect(tree.root.findByProps({accessibilityLabel:'Invite a friend, Choose'}).props.disabled).toBe(false);
  tree.root.findByProps({full:true}).props.onPress();
  expect(close).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});

