import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAppStore } from '../store/appStore';
import { mapDiscoveryCard, type DiscoveryCard, type DiscoveryRow } from './discoveryCard';
import { supabase } from './supabaseClient';

export function localDayRange(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return {
    from: new Date(year, month - 1, date).toISOString(),
    until: new Date(year, month - 1, date + 1).toISOString(),
  };
}

type Cursor = { at: string; id: number };
type Page = { key: string; cards: DiscoveryCard[]; cursor: Cursor | null; loading: boolean; error: boolean };
const pageSize = 24;

export function useDayOutings(owner: string | undefined, day: string, enabled: boolean) {
  const { from, until } = localDayRange(day);
  const revision = useAppStore(s => s.attendanceWriteRevision);
  const key = enabled && owner ? JSON.stringify([owner, from, until, revision]) : '';
  const [page, setPage] = useState<Page>();
  const current = useRef<Page | undefined>(undefined);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (more = false) => {
    if (!key || !owner) return;
    const previous = current.current?.key === key ? current.current : undefined;
    if (more && (!previous?.cursor || previous.loading)) return;
    const cursor = more ? previous!.cursor : null;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const draft = { key, cards: more ? previous!.cards : [], cursor, loading: true, error: false };
    const save = (value: Page) => { current.current = value; setPage(value); };
    save(draft);
    const valid = () => !controller.signal.aborted && useAppStore.getState().session?.user?.id === owner
      && useAppStore.getState().attendanceWriteRevision === revision;
    try {
      const { data, error } = await supabase.rpc('get_day_outings_v1', {
        p_start: from, p_end: until, p_after: cursor?.at ?? null, p_after_id: cursor?.id ?? null,
      }).abortSignal(controller.signal);
      if (!valid()) return;
      if (error || !Array.isArray(data)) throw error || new Error('Invalid date results');
      const member = useAppStore.getState().currentUserId;
      const cards = (data as DiscoveryRow[]).slice(0, pageSize).map(row => mapDiscoveryCard(row, owner, member));
      const last = cards[cards.length - 1];
      const merged = new Map(draft.cards.map(card => [card.id, card]));
      for (const card of cards) merged.set(card.id, card);
      save({ key, cards: [...merged.values()], cursor: data.length > pageSize ? { at: last.startsAt, id: last.id } : null,
        loading: false, error: false });
    } catch {
      if (valid()) save({ ...draft, loading: false, error: true });
    }
  }, [key, owner, from, until, revision]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => request.current?.abort();
  }, [load]));
  const active = key && page?.key === key ? page : undefined;
  return { cards: active?.cards, cursor: active?.cursor, loading: !!key && (active?.loading ?? true),
    error: active?.error ?? false, load };
}
