import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAppStore } from '../../store/appStore.ts';
import { supabase } from '../../lib/supabaseClient.ts';
import { mapDiscoveryCard, type DiscoveryCard, type DiscoveryRow } from './discoveryCard.ts';

const empty: DiscoveryCard[] = [];
export function useInterestOutings(owner: string | undefined, activities: string[], weights: Readonly<Record<string,number>>, enabled: boolean, refresh: number) {
  const attendanceRevision = useAppStore(s => s.attendanceWriteRevision);
  const liked = Object.keys(weights).filter(id => weights[id] > 0).sort((a,b) => weights[b] - weights[a] || a.localeCompare(b));
  const ids = Array.from(new Set([...liked, ...activities])).slice(0, 2);
  const key = enabled && owner && ids.length ? JSON.stringify([owner, ids, refresh, attendanceRevision]) : '';
  const [result, setResult] = useState<{key: string; rows: DiscoveryCard[]}>();
  useFocusEffect(useCallback(() => {
    if (!key || !owner) return;
    const controller = new AbortController();
    const [, selected] = JSON.parse(key) as [string, string[], number];
    setResult(undefined);
    void Promise.allSettled(selected.map(async activity => {
      const { data, error } = await supabase.rpc('search_outings_v1', {
        p_query: '', p_activity: activity, p_after: null, p_after_id: null,
      }).abortSignal(controller.signal);
      if (error || !Array.isArray(data)) return [];
      return (data as DiscoveryRow[]).slice(0, 12).map(row => mapDiscoveryCard(row, owner, useAppStore.getState().currentUserId));
    })).then(pages => {
      if (!controller.signal.aborted && useAppStore.getState().session?.user?.id === owner) {
        setResult({key, rows: pages.flatMap(p => p.status === 'fulfilled' ? p.value : [])});
      }
    });
    return () => controller.abort();
  }, [key, owner]));
  return key && result?.key === key ? result.rows : empty;
}
