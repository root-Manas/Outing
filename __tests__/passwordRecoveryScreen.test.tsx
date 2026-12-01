import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PasswordRecoveryScreen } from '../src/pages/onboarding/PasswordRecoveryScreen.tsx';
import { NeoBtn } from '../src/components/NeoBtn.tsx';
import { NeoInput } from '../src/components/NeoInput.tsx';
import { Sans } from '../src/components/Wordmark.tsx';

const mockSession = { request: jest.fn(), verify: jest.fn(), update: jest.fn(), close: jest.fn() };
jest.mock('../src/features/auth/passwordRecovery.ts', () => ({ createPasswordRecovery: () => mockSession }));
jest.mock('../src/theme/ThemeContext.tsx', () => ({ useTheme: () => ({ t: {} }) }));

it('requires a verified code and matching new passwords before returning to login', async () => {
  const onClose = jest.fn();
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<PasswordRecoveryScreen initialEmail="Sam@Example.com" onClose={onClose} />); });
  const submit = async () => { await act(async () => { tree.root.findByType(NeoBtn).props.onPress(); }); };
  const enter = async (placeholder: string, value: string) => { await act(async () => {
    tree.root.findAllByType(NeoInput).find(n => n.props.placeholder === placeholder)!.props.onChangeText(value);
  }); };
  mockSession.request.mockRejectedValueOnce(new Error('Couldn’t request a code. Try again shortly.'));
  await submit();
  expect(tree.root.findAllByType(NeoInput).map(n => n.props.placeholder)).toEqual(['Email address']);
  expect(tree.root.findAllByType(Sans).map(n => n.props.children)).toContain('Couldn’t request a code. Try again shortly.');
  await submit();
  expect(mockSession.request).toHaveBeenCalledWith('sam@example.com');
  expect(tree.root.findAllByType(NeoInput).map(n => n.props.placeholder)).toEqual(['Reset code']);
  expect(tree.root.findAllByType(Sans).map(n => n.props.children)).toContainEqual(expect.stringContaining('If sam@example.com is linked to an Outing account'));
  await enter('Reset code', '123456');
  mockSession.verify.mockRejectedValueOnce(new Error('Invalid code'));
  await submit();
  expect(tree.root.findAllByType(NeoInput).map(n => n.props.placeholder)).toEqual(['Reset code']);
  await submit();
  expect(mockSession.verify).toHaveBeenCalledWith('sam@example.com', '123456');
  await enter('New password', 'LongStr0ng!');
  await enter('Confirm new password', 'LongStr0ng?');
  await submit();
  expect(mockSession.update).not.toHaveBeenCalled();
  await enter('Confirm new password', 'LongStr0ng!');
  await submit();
  expect(mockSession.update).toHaveBeenCalledWith('LongStr0ng!');
  expect(onClose).not.toHaveBeenCalled();
  await submit();
  expect(onClose).toHaveBeenCalledWith('sam@example.com');
  await act(async () => { tree.unmount(); });
  expect(mockSession.close).toHaveBeenCalled();
});
