import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabaseClient';

interface SearchPerson {
  id: string;
  name: string | null;
  username: string | null;
  city: string | null;
  bio: string | null;
  avatar_url: string | null;
  activities: string[];
}

const peopleSearchInFlight = new Map<string, Promise<SearchPerson[]>>();

export function usePeopleSearch(query: string, userUid?: string | null, reload = 0) {
  const normalized = query.trim().toLowerCase();
  const cacheKey = JSON.stringify([userUid, normalized, reload]);
  const [peopleError, setPeopleError] = useState('');
  const [peopleResults, setPeopleResults] = useState<SearchPerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [resultKey, setResultKey] = useState('');
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    setResultKey(cacheKey);
    setPeopleError('');
    if (!userUid || normalized.length < 2) {
      setPeopleResults([]);
      setPeopleLoading(false);
      return;
    }

    setPeopleResults([]);
    setPeopleLoading(true);

    const fetchPeople = async (): Promise<SearchPerson[]> => {
      const existing = peopleSearchInFlight.get(cacheKey);
      if (existing) return existing;
      const next = (async () => {
        const { data, error } = await supabase.rpc('search_users_v1', {
          p_query: normalized,
          p_limit: 25,
        });
        if (error) throw error;
        const mapped = Array.isArray(data) ? data : [];
        return mapped.map((item: any) => ({
          id: String(item.id),
          name: item.name || null,
          username: item.username || null,
          city: item.city || null,
          bio: item.bio || null,
          avatar_url: item.avatar_url || null,
          activities: Array.isArray(item.activities) ? item.activities : [],
        })) as SearchPerson[];
      })();
      peopleSearchInFlight.set(cacheKey, next);
      try {
        return await next;
      } finally {
        peopleSearchInFlight.delete(cacheKey);
      }
    };

    const timer = setTimeout(async () => {
      if (cancelled) return;
      let rows: SearchPerson[];
      try {
        rows = await fetchPeople();
      } catch {
        if (!cancelled) {
          setPeopleLoading(false);
          setPeopleError('Could not search people. Try again.');
        }
        return;
      }
      if (cancelled) return;
      setPeopleResults(rows);
      setPeopleLoading(false);
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [normalized, cacheKey, userUid]));

  return resultKey === cacheKey ? { peopleResults, peopleLoading, peopleError }
    : { peopleResults: [], peopleLoading: !!userUid && normalized.length >= 2, peopleError: '' };
}
