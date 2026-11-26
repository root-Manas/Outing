import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabaseClient';

const noDistances = new Map<number, number>();

export function useOutingDistances(key: string, ids: string, enabled: boolean) {
  const [result, setResult] = useState<{ key: string; at: number; distances: Map<number, number> }>();
  const cache = useRef(result);
  useFocusEffect(useCallback(() => {
    if (!enabled || !ids || !key) return;
    if (cache.current?.key === key && Date.now() - cache.current.at < 300_000) return;
    let active = true;
    async function read() {
      const { data, error } = await supabase.rpc('get_my_outing_distances_v1', { p_ids: ids.split(',').map(Number) });
      if (!active || error) return;
      const distances = new Map<number, number>();
      for (const row of data || []) {
        if (Number.isFinite(row.distance_m)) distances.set(Number(row.outing_id), row.distance_m);
      }
      const next = { key, at: Date.now(), distances };
      cache.current = next;
      setResult(next);
    }
    void read().catch(() => {});
    return () => { active = false; };
  }, [enabled, key, ids]));
  return result?.key === key ? result.distances : noDistances;
}
