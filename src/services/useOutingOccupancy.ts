import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';

export function useOutingOccupancy(ids: string) {
  const uid = useAppStore(s => s.session?.user?.id);
  useFocusEffect(useCallback(() => {
    if (!uid || !ids) return;
    let active = true;
    let fetching = false;
    const outingIds = ids.split(',').slice(0, 200).map(Number);
    const refresh = async () => {
      if (!active || fetching || AppState.currentState !== 'active') return;
      fetching = true;
      const revision = useAppStore.getState().attendanceWriteRevision;
      try {
        const { data, error } = await supabase.rpc('get_outing_occupancy_v1', { p_ids: outingIds });
        if (error || !data || !active || revision !== useAppStore.getState().attendanceWriteRevision || useAppStore.getState().session?.user?.id !== uid) return;
        const counts = new Map<number, number>(data.map((row: {id: number; attendance_count: number}) => [Number(row.id), Number(row.attendance_count)]));
        const outings = useAppStore.getState().outings;
        if (outings.some(o => counts.has(o.id) && counts.get(o.id) !== o.attendees)) {
          useAppStore.setState({ outings: outings.map(o => counts.has(o.id) ? { ...o, attendees: counts.get(o.id)! } : o) });
        }
      } catch { /* The last successful count remains available offline. */ }
      finally { fetching = false; }
    };
    void refresh();
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { active = false; resume.remove(); };
  }, [uid, ids]));
}
