import { useMemo } from 'react';
import { useAppStore } from '../../store/appStore.ts';
import { supabase } from '../../lib/supabaseClient.ts';

type JoinResult = 'confirmed' | 'pending' | 'already' | 'full' | 'blocked';
type LeaveResult = 'left' | 'not_joined' | 'blocked';

async function changeAttendance<T extends JoinResult | LeaveResult>(outingId: number, leave: boolean, outcomes: readonly T[], reason?: string): Promise<T> {
  const account = useAppStore.getState().session?.user?.id;
  const { data, error } = leave ? await supabase.rpc('leave_outing_with_reason_v1', { p_outing: outingId, p_reason: reason?.trim() || null })
    : await supabase.rpc('set_my_outing_attendance_v2', { p_outing: outingId, p_leave: false });
  if (error) throw error;
  if (!data || !outcomes.includes(data.decision)) throw new Error('Unknown outing attendance response.');
  const result: T = data.decision;
  if (result === 'blocked' || !account || account !== useAppStore.getState().session?.user?.id) return result;
  useAppStore.setState(state => {
    const member = state.currentUserId;
    const participants = { ...state.outingParticipants[outingId] };
    if (leave) delete participants[member];
    else if (result !== 'full') participants[member] = result === 'pending' ? 'pending' : 'confirmed';
    return {
      attendanceWriteRevision: state.attendanceWriteRevision + 1,
      outingParticipants: { ...state.outingParticipants, [outingId]: participants },
      outings: state.outings.filter(o => !(leave && o.id === outingId && o.visibility === 'private')).map(o =>
        o.id !== outingId ? o : {
          ...o,
          attendees: Number.isInteger(data.seats) ? data.seats : o.attendees,
          discoveryOnly: result === 'full' ? o.discoveryOnly : leave,
          invitedUserIds: result === 'full' ? o.invitedUserIds : o.invitedUserIds.filter(id => id !== member),
        }),
    };
  });
  void useAppStore.getState().syncBackendData().catch(() => undefined);
  return result;
}

export function joinOuting(outingId: number): Promise<JoinResult> {
  return changeAttendance(outingId, false, ['confirmed', 'pending', 'already', 'full', 'blocked'] as const);
}

export function leaveOuting(outingId: number, reason?: string): Promise<LeaveResult> {
  return changeAttendance(outingId, true, ['left', 'not_joined', 'blocked'] as const, reason);
}

export async function joinOrRsvpOuting(
  outingId: number,
  opts: { uid?: string | null; userId: number; invited: boolean },
): Promise<JoinResult> {
  if (opts.uid) return joinOuting(outingId);
  const state = useAppStore.getState();
  if (opts.invited) return state.acceptInvitation(outingId, opts.userId);
  return state.rsvpOuting(outingId, opts.userId);
}

export async function getOutingRequests(outingId: number): Promise<{ user_id: string; display_name: string }[]> {
  const { data, error } = await supabase.rpc('get_outing_requests_v1', { p_outing: outingId });
  if (error) throw error;
  return data || [];
}

export async function reviewOutingRequest(outingId: number, memberUid: string, approve: boolean): Promise<string> {
  const { data, error } = await supabase.rpc('change_outing_attendance_v1', {
    p_outing: outingId, p_member: memberUid, p_approve: approve,
  });
  if (error) throw error;
  await useAppStore.getState().syncBackendData({ force: true }).catch(() => undefined);
  return data;
}

export function useOutingInvitations(): ReadonlySet<number> {
  const member = useAppStore(s => s.currentUserId);
  const attendance = useAppStore(s => s.outingParticipants);
  return useMemo(() => new Set(Object.keys(attendance).map(Number)
    .filter(id => attendance[id]?.[member] === 'invited')), [attendance, member]);
}
