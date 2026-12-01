import { outingStart } from './outingSchedule.ts';
import type { Outing, ParticipantStatus } from '../../store/appStore.ts';

type Kind = 'host' | 'invited' | 'joined' | 'pending' | 'full' | 'private' | 'review' | 'open' | 'ended';

interface Viewer {
  userId: number;
  uid?: string | null;
  status?: ParticipantStatus | null;
  invited?: boolean;
  now: number;
}

export function outingAccess(outing: Outing, viewer: Viewer): {
  kind: Kind; label: string; canJoin: boolean; canWithdraw: boolean;
} {
  const { userId, uid, status, now } = viewer;
  const host = outing.hostUserId ? outing.hostUserId === uid : outing.createdBy === userId;
  if (host) return { kind: 'host', label: 'Manage outing', canJoin: false, canWithdraw: false };
  const invited = status === 'invited' || (!status && (viewer.invited || outing.invitedUserIds.includes(userId)));
  const privateMember = invited || status === 'confirmed' || status === 'attended' || status === 'missed' || status === 'pending';
  if (outing.visibility === 'private' && !privateMember) return { kind: 'private', label: 'Invite only', canJoin: false, canWithdraw: false };
  const start = outingStart(outing).getTime();
  if (!(start > now)) return { kind: 'ended', label: 'Outing has started', canJoin: false, canWithdraw: false };
  if (status === 'confirmed' || status === 'attended') return { kind: 'joined', label: 'Going', canJoin: false, canWithdraw: true };
  if (status === 'pending') return { kind: 'pending', label: 'Request pending', canJoin: false, canWithdraw: true };
  if (outing.attendees >= outing.max) return { kind: 'full', label: 'Outing full', canJoin: false, canWithdraw: !!invited };
  if (invited) return { kind: 'invited', label: 'Accept invitation', canJoin: true, canWithdraw: true };
  if (outing.joinMode === 'host_review') return { kind: 'review', label: 'Request to join', canJoin: true, canWithdraw: false };
  return { kind: 'open', label: 'Join outing', canJoin: true, canWithdraw: false };
}
