import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { AppState, type ViewToken } from 'react-native';
import { supabase } from '../../lib/supabaseClient.ts';
import { useAppStore } from '../../store/appStore.ts';

type Counts = ReadonlyMap<number, number>;
const empty: Counts = new Map();
const freshness = 60_000;

export function socialProofLabel(count: number | undefined) {
  if (!count) return '';
  return count === 1 ? '1 person you follow is going' : `${count} people you follow are going`;
}

export function useProofViewport(list: readonly number[]) {
  const [visible, setVisible] = useState<number[]>([]);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const ids = viewableItems.filter(({ item }) => !item.kind || item.kind === 'Outings').map(({ item }) => Number(item.id));
    setVisible(previous => previous.join(',') === ids.join(',') ? previous : ids);
  }, []);
  const allowed = new Set(list);
  const ids = visible.filter(id => allowed.has(id));
  return { ids: ids.length ? ids : list.slice(0, 5), onViewableItemsChanged };
}

export function useOutingSocialProof(owner: string | undefined, ids: readonly number[]) {
  const scope = useAppStore(s => JSON.stringify([owner, s.attendanceWriteRevision, s.follows, s.incomingFollows, s.blockedUsers]));
  const key = [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 48).sort((a,b) => a-b).join(',');
  const [active, setActive] = useState(false);
  const [snapshot, setSnapshot] = useState<{scope: string; counts: Counts; expires: number}>();
  const generation = useRef(0);
  useFocusEffect(useCallback(() => {
    const reset = (on: boolean) => {
      generation.current++;
      setSnapshot(undefined);
      setActive(on);
    };
    reset(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
    const subscription = AppState.addEventListener('change', state => reset(state === 'active'));
    return () => { subscription.remove(); reset(false); };
  }, []));
  useEffect(() => {
    if (!active || !owner || !key) return;
    const current = generation.current;
    let alive = true;
    const requested = key.split(',').map(Number);
    let sequence = 0;
    async function refresh() {
      const request = ++sequence;
      try {
        const {data, error} = await supabase.rpc('get_outing_social_proof_v1', {p_ids: requested});
        if (!alive || request !== sequence || current !== generation.current) return;
        const counts = new Map<number, number>();
        if (!error && Array.isArray(data)) for (const row of data) {
          const id = Number(row.id), count = Number(row.followed_going);
          if (requested.includes(id) && Number.isSafeInteger(count) && count > 0) counts.set(id, count);
        }
        setSnapshot({scope, counts, expires: Date.now() + freshness});
      } catch {
        if (alive && request === sequence && current === generation.current) setSnapshot(undefined);
      }
    }
    const debounce = setTimeout(() => { void refresh(); }, 120);
    const timer = setInterval(() => { setSnapshot(undefined); void refresh(); }, freshness);
    return () => { alive = false; clearTimeout(debounce); clearInterval(timer); };
  }, [active, key, owner, scope]);
  return active && owner && snapshot?.scope === scope && snapshot.expires > Date.now() ? snapshot.counts : empty;
}
