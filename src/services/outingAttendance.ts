import { useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

type JoinResult = 'confirmed' | 'pending' | 'already' | 'full' | 'blocked';
type LeaveResult = 'left' | 'not_joined' | 'blocked';

async function changeAttendance<T extends JoinResult | LeaveResult>(outingId: number, leave: boolean, outcomes: readonly T[]): Promise<T> {
  const account = useAppStore.getState().session?.user?.id;
  const { data, error } = await supabase.rpc('set_my_outing_attendance_v2', { p_outing: outingId, p_leave: leave });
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

export function leaveOuting(outingId: number): Promise<LeaveResult> {
  return changeAttendance(outingId, true, ['left', 'not_joined', 'blocked'] as const);
}

export function useOutingInvitations(): ReadonlySet<number> {
  const member = useAppStore(s => s.currentUserId);
  const attendance = useAppStore(s => s.outingParticipants);
  return useMemo(() => new Set(Object.keys(attendance).map(Number)
    .filter(id => attendance[id]?.[member] === 'invited')), [attendance, member]);
}
