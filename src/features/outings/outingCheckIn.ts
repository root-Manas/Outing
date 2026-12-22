import { supabase } from '../../lib/supabaseClient.ts';
import { useAppStore, type Outing, type ParticipantStatus } from '../../store/appStore.ts';
import { outingStart } from './outingSchedule.ts';

export type CheckInDecision = 'attended' | 'already' | 'needs_host' | 'too_early' | 'closed' | 'not_going' | 'forbidden' | 'unavailable';

export interface CheckInRosterMember {
  user_id: string;
  display_name: string;
  avatar_url?: string | null;
  status: 'going' | 'attended' | 'missed';
  is_mod: boolean;
  checked_in_at?: string | null;
}

export function outingEndMs(outing: Pick<Outing, 'date' | 'time' | 'startTime' | 'endTime'>): number {
  if (outing.endTime) {
    const ms = new Date(outing.endTime).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  return outingStart(outing).getTime();
}

export function isCheckInWindowOpen(
  outing: Pick<Outing, 'date' | 'time' | 'startTime' | 'endTime'>,
  now = Date.now(),
): boolean {
  const startMs = outingStart(outing).getTime();
  const endMs = outingEndMs(outing);
  return now >= startMs - 30 * 60_000 && now <= endMs + 4 * 3600_000;
}

export function isOutingFinished(
  outing: Pick<Outing, 'date' | 'time' | 'startTime' | 'endTime'>,
  now = Date.now(),
): boolean {
  return now >= outingEndMs(outing);
}

export function computeOutingPostPhase(
  outing: Pick<Outing, 'date' | 'time' | 'startTime' | 'endTime' | 'createdBy' | 'hostUserId'>,
  opts: { userId: number; uid?: string | null; status?: ParticipantStatus | null },
  now = Date.now(),
): { phase: 'pre' | 'post'; canPostRecap: boolean } {
  const finished = isOutingFinished(outing, now);
  if (!finished) return { phase: 'pre', canPostRecap: false };
  const isHost = opts.uid && outing.hostUserId ? outing.hostUserId === opts.uid : outing.createdBy === opts.userId;
  const verified = isHost || opts.status === 'attended';
  return { phase: verified ? 'post' : 'pre', canPostRecap: verified };
}

export async function checkInSelf(
  outingId: number,
  coords?: { latitude: number; longitude: number } | null,
): Promise<{ status: CheckInDecision; xp: number }> {
  const { data, error } = await supabase.rpc('check_in_outing_v1', {
    p_outing: outingId,
    p_member: null,
    p_lat: coords?.latitude ?? null,
    p_lng: coords?.longitude ?? null,
  });
  if (error) throw error;
  const status = (data?.status || 'unavailable') as CheckInDecision;
  const xp = Number(data?.xp || 0);
  if (status === 'attended' || status === 'already') {
    useAppStore.setState((state) => ({
      outingParticipants: {
        ...state.outingParticipants,
        [outingId]: {
          ...state.outingParticipants[outingId],
          [state.currentUserId]: 'attended',
        },
      },
    }));
    void useAppStore.getState().syncBackendData().catch(() => undefined);
  }
  return { status, xp };
}

export async function checkInMember(outingId: number, memberUid: string): Promise<{ status: CheckInDecision; xp: number }> {
  const { data, error } = await supabase.rpc('check_in_outing_v1', {
    p_outing: outingId,
    p_member: memberUid,
    p_lat: null,
    p_lng: null,
  });
  if (error) throw error;
  return { status: (data?.status || 'unavailable') as CheckInDecision, xp: Number(data?.xp || 0) };
}

export async function checkInAllMembers(outingId: number): Promise<number> {
  const { data, error } = await supabase.rpc('check_in_all_outing_v1', {
    p_outing: outingId,
  });
  if (error) throw error;
  return Number(data || 0);
}

export async function setOutingMod(outingId: number, memberUid: string, isMod: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_outing_mod_v1', {
    p_outing: outingId,
    p_member: memberUid,
    p_is_mod: isMod,
  });
  if (error) throw error;
}

export async function getOutingCheckinRoster(outingId: number): Promise<CheckInRosterMember[]> {
  const { data, error } = await supabase.rpc('get_outing_checkin_roster_v1', {
    p_outing: outingId,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}
