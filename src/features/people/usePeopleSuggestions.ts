import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabaseClient.ts';

export interface SuggestedPerson {
  id: string;
  name: string;
  username: string | null;
  city: string | null;
  avatar_url: string | null;
  sharedOutings: number;
  sharedActivities: number;
  mutualFollows: number;
  score: number;
}

interface Page {
  people: SuggestedPerson[];
  searchRequired: boolean;
}

const empty: Page = { people: [], searchRequired: false };

export function usePeopleSuggestions(owner: string | null | undefined, {
  outingId, exclude = [], limit = 20, reload = 0,
}: { outingId?: number; exclude?: readonly string[]; limit?: number; reload?: number } = {}) {
  const excluded = JSON.stringify([...new Set(exclude)].sort());
  const key = JSON.stringify([owner, outingId, excluded, limit, reload]);
  const [result, setResult] = useState<{key: string; page: Page; error: boolean}>();
  useFocusEffect(useCallback(() => {
    let active = true;
    setResult(undefined);
    if (!owner) return;
    const load = async (): Promise<Page> => {
      const ids: string[] = JSON.parse(excluded);
      const ranked = await supabase.rpc('suggest_people_v1', {
        p_outing: outingId ?? null, p_exclude: ids, p_limit: limit,
      });
      const missing = ranked.error?.code === 'PGRST202' && outingId == null;
      if (ranked.error && !missing) throw ranked.error;
      if (!missing && !Array.isArray(ranked.data)) throw new Error('Unexpected suggestions response');
      let rows = ranked.data || [];
      let searchRequired = false;
      if (outingId == null && !rows.length) {
        const directory = await supabase.rpc('discover_people_v1', { p_query: '' });
        if (directory.error || !Array.isArray(directory.data?.people)) throw new Error('People unavailable');
        rows = directory.data.people;
        searchRequired = directory.data.search_required === true;
      }
      const seen = new Set([owner, ...ids]);
      const people: SuggestedPerson[] = [];
      for (const row of rows) {
        const id = row.user_id ?? row.id;
        if (typeof id !== 'string' || !id || seen.has(id)) continue;
        seen.add(id);
        people.push({
          id, name: row.display_name || row.name || row.username || 'Member',
          username: row.username || null, city: row.city || null, avatar_url: row.avatar_url || null,
          sharedOutings: Number(row.shared_outings || 0), sharedActivities: Number(row.shared_activities || 0),
          mutualFollows: Number(row.mutual_follows || 0), score: Number(row.score || 0),
        });
        if (people.length >= limit) break;
      }
      return { people, searchRequired };
    };
    void load().then(page => {
      if (active) setResult({ key, page, error: false });
    }).catch(() => {
      if (active) setResult({ key, page: empty, error: true });
    });
    return () => { active = false; };
  }, [owner, outingId, excluded, limit, key]));
  const current = result?.key === key ? result : undefined;
  return { ...(current?.page ?? empty), loading: !!owner && !current, error: current?.error ?? false };
}
