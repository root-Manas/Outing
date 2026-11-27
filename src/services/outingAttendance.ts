import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

type JoinResult = 'confirmed' | 'pending' | 'already' | 'full' | 'blocked';
export async function joinOuting(outingId: number): Promise<JoinResult> {
  const { data, error } = await supabase.rpc('change_outing_attendance_v1', { p_outing: outingId });
  if (error) throw error;
  if (!['confirmed', 'pending', 'already', 'full', 'blocked'].includes(data)) {
    throw new Error('Unknown outing attendance response.');
  }
  if (data === 'confirmed' || data === 'pending' || data === 'already') {
    await useAppStore.getState().syncBackendData({ force: true }).catch(() => undefined);
  }
  return data as JoinResult;
}

const noInvitations: ReadonlySet<number> = new Set<number>();

export function useOutingInvitations(): ReadonlySet<number> {
  const uid = useAppStore(s => s.session?.user?.id);
  const outings = useAppStore(s => s.outings);
  const [result, setResult] = useState<{ uid: string; ids: Set<number> }>();
  useFocusEffect(useCallback(() => {
    let active = true;
    if (uid && outings.length > 0) {
      void (async () => {
        try {
          const { data, error } = await supabase.from('outing_attendees').select('outing_id')
            .eq('user_id', uid).eq('status', 'invited');
          if (active && !error) setResult({ uid, ids: new Set((data || []).map(row => Number(row.outing_id))) });
        } catch {
          // Keep the most recent successful read for this account.
        }
      })();
    }
    return () => { active = false; };
  }, [uid, outings]));
  return result && result.uid === uid ? result.ids : noInvitations;
}
