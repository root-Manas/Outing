import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabaseClient.ts';

interface SearchPerson {
  id: string;
  name: string | null;
  username: string | null;
  city: string | null;
  bio: string | null;
  avatar_url: string | null;
  activities: string[];
}

type PeoplePage = { rows: SearchPerson[]; searchRequired: boolean };
const peopleSearchInFlight = new Map<string, Promise<PeoplePage>>();

export function usePeopleSearch(query: string, userUid?: string | null, reload = 0, discovery = false) {
  const normalized = query.trim().toLowerCase();
  const cacheKey = JSON.stringify([userUid, normalized, reload, discovery]);
  const enabled = !!userUid && (normalized.length >= 2 || (discovery && !normalized));
  const [searchRequired, setSearchRequired] = useState(false);
  const [peopleError, setPeopleError] = useState('');
  const [peopleResults, setPeopleResults] = useState<SearchPerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [resultKey, setResultKey] = useState('');
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    setResultKey(cacheKey);
    setPeopleError('');
    setSearchRequired(false);
    if (!enabled) {
      setPeopleResults([]);
      setPeopleLoading(false);
      return;
    }

    setPeopleResults([]);
    setPeopleLoading(true);

    const fetchPeople = async (): Promise<PeoplePage> => {
      const existing = peopleSearchInFlight.get(cacheKey);
      if (existing) return existing;
      const next = (async () => {
        const { data, error } = discovery
          ? await supabase.rpc('discover_people_v1', { p_query: normalized })
          : await supabase.rpc('search_users_v1', {
          p_query: normalized,
          p_limit: 25,
        });
        if (error) throw error;
        const items = discovery ? data?.people : data;
        if (!Array.isArray(items)) throw new Error('Unexpected people response');
        const rows = items.map((item: any) => ({
          id: String(item.id),
          name: item.name || null,
          username: item.username || null,
          city: item.city || null,
          bio: item.bio || null,
          avatar_url: item.avatar_url || null,
          activities: Array.isArray(item.activities) ? item.activities : [],
        })) as SearchPerson[];
        return { rows, searchRequired: discovery && data?.search_required === true };
      })();
      peopleSearchInFlight.set(cacheKey, next);
      try {
        return await next;
      } finally {
        peopleSearchInFlight.delete(cacheKey);
      }
    };

    const load = async () => {
      if (cancelled) return;
      let page: PeoplePage;
      try {
        page = await fetchPeople();
      } catch {
        if (!cancelled) {
          setPeopleLoading(false);
          setPeopleError('Could not search people. Try again.');
        }
        return;
      }
      if (cancelled) return;
      setPeopleResults(page.rows);
      setSearchRequired(page.searchRequired);
      setPeopleLoading(false);
    };
    const timer = normalized ? setTimeout(load, 260) : undefined;
    if (!normalized) void load();

    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [normalized, cacheKey, enabled, discovery]));

  return resultKey === cacheKey ? { peopleResults, peopleLoading, peopleError, searchRequired }
    : { peopleResults: [], peopleLoading: enabled, peopleError: '', searchRequired: false };
}
