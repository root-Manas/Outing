import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabaseClient.ts';

interface SearchOuting {
  id: number;
  title: string;
  activity_id: string;
  activity_label: string | null;
  start_time: string;
  location_name: string | null;
}
interface Page {
  key: string;
  rows: SearchOuting[];
  more: boolean;
  error: boolean;
  busy: boolean;
}
const empty: Page = {
  key: '',
  rows: [],
  more: false,
  error: false,
  busy: false,
};

export function useOutingSearch(
  uid: string | null | undefined,
  query: string,
  activity: string | null,
  reload: number,
) {
  const enabled = !!uid && (!!activity || query.length >= 2);
  const key = JSON.stringify([uid, query, activity, reload]);
  const generation = useRef(0);
  const locked = useRef(false);
  const [page, setPage] = useState(empty);
  const read = useCallback(
    async (previous: SearchOuting[], token: number) => {
      if (locked.current || token !== generation.current) return;
      locked.current = true;
      const last = previous[previous.length - 1];
      setPage({ key, rows: previous, more: false, busy: true, error: false });
      try {
        const { data, error } = await supabase.rpc('search_outings_v1', {
          p_query: query,
          p_activity: activity,
          p_after: last?.start_time ?? null,
          p_after_id: last?.id ?? null,
        });
        if (error) throw error;
        if (token !== generation.current) return;
        const rows: SearchOuting[] = data || [];
        const merged = new Map(previous.map(item => [item.id, item]));
        for (const item of rows.slice(0, 24)) merged.set(item.id, item);
        setPage({
          key,
          rows: [...merged.values()],
          more: rows.length > 24,
          busy: false,
          error: false,
        });
      } catch {
        if (token === generation.current)
          setPage({
            key,
            rows: previous,
            more: false,
            busy: false,
            error: true,
          });
      } finally {
        if (token === generation.current) locked.current = false;
      }
    },
    [activity, key, query],
  );
  useFocusEffect(
    useCallback(() => {
      const token = ++generation.current;
      locked.current = false;
      if (!enabled) return;
      setPage({ ...empty, key, busy: true });
      const timer = setTimeout(() => {
        void read([], token);
      }, 240);
      return () => {
        ++generation.current;
        clearTimeout(timer);
      };
    }, [enabled, key, read]),
  );
  const current =
    enabled && page.key === key ? page : { ...empty, busy: enabled };
  return {
    ...current,
    enabled,
    next: () => {
      if (enabled && !current.busy && (current.error || current.more))
        void read(current.rows, generation.current);
    },
  };
}
