import { NativeModules } from 'react-native';
import { makeShareUrl } from './shareTarget.ts';

export async function invitePhoneContact(): Promise<boolean> {
  const picker = NativeModules.OutingContactInvitation;
  if (!picker) throw new Error('Contact invitations require an updated mobile build.');
  return picker.open('Join me on Outing\n' + makeShareUrl('invite'));
}
