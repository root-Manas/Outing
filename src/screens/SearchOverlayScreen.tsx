import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, TextInput, Pressable, ScrollView, Text, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { Syne, Sans } from '../components/Wordmark';
import { sp } from '../theme/tokens';
import { ACTIVITIES, MONTH_SHORT } from '../data/catalog';
import { useAppStore } from '../store/appStore';
import { supabase } from '../services/supabaseClient';

type FilterType = 'All' | 'Outings' | 'Groups' | 'People';

interface SearchPerson {
  id: string;
  name: string | null;
  username: string | null;
  city: string | null;
  bio: string | null;
  avatar_url: string | null;
  activities: string[];
}

const PEOPLE_SEARCH_CACHE_TTL_MS = 2 * 60 * 1000;
const peopleSearchCache = new Map<string, { at: number; rows: SearchPerson[] }>();
const peopleSearchInFlight = new Map<string, Promise<SearchPerson[]>>();

export function SearchOverlayScreen({ navigation }: any) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterType>('All');
  
  const currentUserId = useAppStore((s) => s.currentUserId);
  const outings = useAppStore((s) => s.outings);
  const groups = useAppStore((s) => s.groups);
  const canSeeOuting = useAppStore((s) => s.canSeeOuting);
  const profile = useAppStore((s) => s.profile);
  const syncBackendData = useAppStore((s) => s.syncBackendData);
  const [refreshing, setRefreshing] = useState(false);
  const [peopleResults, setPeopleResults] = useState<SearchPerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncBackendData({ force: true });
    } finally {
      setRefreshing(false);
    }
  }, [syncBackendData]);

  const myActivities = useMemo(() => profile.activities ?? [], [profile.activities]);
  const normalized = query.trim().toLowerCase();

  useEffect(() => {
    let cancelled = false;
    if (normalized.length < 2) {
      setPeopleResults([]);
      setPeopleLoading(false);
      return;
    }

    const cached = peopleSearchCache.get(normalized);
    const isFresh = !!cached && (Date.now() - cached.at < PEOPLE_SEARCH_CACHE_TTL_MS);
    if (isFresh) {
      setPeopleResults(cached!.rows);
      setPeopleLoading(false);
      return;
    }
    setPeopleLoading(true);

    const fetchPeople = async (): Promise<SearchPerson[]> => {
      const existing = peopleSearchInFlight.get(normalized);
      if (existing) return existing;
      const next = (async () => {
        const { data, error } = await supabase.rpc('search_users_v1', {
          p_query: normalized,
          p_limit: 25,
        });
        if (error) return [];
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
      peopleSearchInFlight.set(normalized, next);
      try {
        return await next;
      } finally {
        peopleSearchInFlight.delete(normalized);
      }
    };

    const timer = setTimeout(async () => {
      if (cancelled) return;
      const rows = await fetchPeople();
      if (cancelled) return;
      peopleSearchCache.set(normalized, { at: Date.now(), rows });
      if (peopleSearchCache.size > 40) {
        const firstKey = peopleSearchCache.keys().next().value;
        if (firstKey) peopleSearchCache.delete(firstKey);
      }
      setPeopleResults(rows);
      setPeopleLoading(false);
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [normalized]);

  const results = useMemo(() => {
    // Filter Groups from store
    const filteredGroups = groups.filter((g) => {
      if (!normalized) return true;
      return g.name.toLowerCase().includes(normalized) || g.activity.toLowerCase().includes(normalized);
    }).sort((a, b) => b.members - a.members);

    // Filter Outings from store
    const outingItems = outings.filter((o) => {
      if (!canSeeOuting(o.id, currentUserId)) return false;
      if (!normalized) return true;
      return o.title.toLowerCase().includes(normalized) || o.location.toLowerCase().includes(normalized) || o.group.toLowerCase().includes(normalized);
    }).map(o => {
      const daysAway = Math.max(0, (new Date(`${o.date}T${o.time}`).getTime() - Date.now()) / 86400000);
      let score = 100 - daysAway;
      if (myActivities.includes(o.activity)) score += 20;
      return { ...o, score };
    }).sort((a, b) => b.score - a.score);

    return { people: peopleResults, groups: filteredGroups, outings: outingItems };
  }, [canSeeOuting, currentUserId, groups, myActivities, normalized, outings, peopleResults]);

  // Top Match
  let topMatch: any = null;
  let topMatchType: 'group' | 'outing' | 'person' | null = null;
  if (normalized) {
    const topPerson = results.people[0];
    const topGroup = results.groups[0];
    const topOuting = results.outings[0];
    if (topPerson) {
      topMatch = topPerson;
      topMatchType = 'person';
    } else if (topOuting && (!topGroup || topOuting.score > 50)) {
      topMatch = topOuting;
      topMatchType = 'outing';
    } else if (topGroup) {
      topMatch = topGroup;
      topMatchType = 'group';
    }
  }

  const suggestedOutings = results.outings.slice(0, 5);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* Header */}
      <View style={{ paddingTop: Math.max(insets.top, sp.md), paddingBottom: sp.md, backgroundColor: t.surfaceHigh, borderBottomWidth: 1, borderBottomColor: t.border }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: sp.lg, marginBottom: sp.lg }}>
          <Syne size={28} style={{ color: t.text }}>Discover</Syne>
        </View>

        {/* Search Input */}
        <View style={{ paddingHorizontal: sp.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderRadius: 20, paddingHorizontal: 16, height: 50, borderWidth: 1, borderColor: t.border }}>
            <Text style={{ fontSize: 18, marginRight: 12 }}>🔍</Text>
            <TextInput
              autoFocus
              placeholder="Search people, groups, or outings..."
              placeholderTextColor={t.textDim}
              value={query}
              onChangeText={setQuery}
              style={{ flex: 1, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 16, padding: 0 }}
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} style={{ padding: 8 }}>
                <Text style={{ fontSize: 14, color: t.textMute }}>✖</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: sp.lg, gap: 10, marginTop: sp.md }}>
          {(['All', 'Outings', 'Groups', 'People'] as FilterType[]).map(f => (
            <Pressable 
              key={f} 
              onPress={() => setActiveFilter(f)}
              style={{ 
                paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, 
                backgroundColor: activeFilter === f ? t.text : 'transparent',
                borderWidth: 1, borderColor: activeFilter === f ? t.text : t.border 
              }}
            >
              <Sans size={14} weight="700" color={activeFilter === f ? t.bg : t.textDim}>{f}</Sans>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
        contentContainerStyle={{ paddingBottom: 120 }}
      >
        {!normalized ? (
          <>
            {/* Suggested Outings */}
            <View style={{ paddingVertical: sp.xl }}>
              <Syne size={18} style={{ color: t.text, paddingHorizontal: sp.lg, marginBottom: sp.sm }}>Suggested For You</Syne>
              <Sans size={13} color={t.textDim} style={{ paddingHorizontal: sp.lg, marginBottom: sp.md }}>
                {myActivities.length > 0 ? `Based on your ${myActivities[0]} activity.` : 'Explore nearby outings.'}
              </Sans>
              {suggestedOutings.length === 0 && (
                <View style={{ padding: sp.xl, alignItems: 'center' }}>
                  <Text style={{ fontSize: 32, marginBottom: 8 }}>🏃</Text>
                  <Sans size={14} color={t.textDim} style={{ textAlign: 'center' }}>No outings yet. Create one to get started!</Sans>
                </View>
              )}
              {suggestedOutings.map(o => {
                const activityObj = ACTIVITIES.find(a => a.id === o.activity);
                const mth = MONTH_SHORT[new Date(o.date).getMonth()];
                const dt = new Date(o.date).getDate();
                return (
                  <Pressable key={o.id} onPress={() => navigation.navigate('OutingDetails', { outingId: o.id })} style={{ flexDirection: 'row', paddingHorizontal: sp.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.surface }}>
                    <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: sp.md }}>
                      <Text style={{ fontSize: 24 }}>{activityObj?.emoji}</Text>
                    </View>
                    <View style={{ flex: 1, justifyContent: 'center' }}>
                      <Syne size={16} style={{ color: t.text, marginBottom: 4 }} numberOfLines={1}>{o.title}</Syne>
                      <Sans size={13} color={t.textDim}>{o.location} • {mth} {dt}</Sans>
                    </View>
                    <View style={{ justifyContent: 'center' }}>
                      <Sans size={12} weight="700" color={t.accent}>{o.time}</Sans>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : (
          <View style={{ paddingTop: sp.md }}>
            {/* Top Match */}
            {activeFilter === 'All' && topMatch && (
              <View style={{ paddingHorizontal: sp.lg, paddingBottom: sp.xl }}>
                <Syne size={14} style={{ color: t.accent, textTransform: 'uppercase', marginBottom: sp.sm, letterSpacing: 1 }}>Top Match</Syne>
                <Pressable 
                  onPress={() => {
                    if (topMatchType === 'outing') navigation.navigate('OutingDetails', { outingId: topMatch.id });
                    if (topMatchType === 'group') navigation.navigate('GroupDetails', { groupId: topMatch.id });
                    if (topMatchType === 'person') navigation.navigate('UserDetails', { userUid: topMatch.id });
                  }}
                  style={{ backgroundColor: t.surface, borderRadius: 20, padding: sp.md, borderWidth: 1, borderColor: t.accent, flexDirection: 'row', alignItems: 'center' }}
                >
                  <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: sp.md }}>
                    <Text style={{ fontSize: 24 }}>
                      {ACTIVITIES.find(a => a.id === topMatch.activity)?.emoji || '📍'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Syne size={18} style={{ color: t.text, marginBottom: 4 }}>{topMatch.title || topMatch.name}</Syne>
                    <Sans size={13} color={t.textDim}>
                      {topMatchType === 'group'
                        ? `${topMatch.members} Members`
                        : topMatchType === 'person'
                          ? `@${topMatch.username || 'member'}`
                          : `${topMatch.location}`}
                    </Sans>
                  </View>
                  <View style={{ backgroundColor: t.accent, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 }}>
                    <Sans size={12} weight="700" color={t.bg}>View</Sans>
                  </View>
                </Pressable>
              </View>
            )}

            {(activeFilter === 'All' || activeFilter === 'People') && (
              <View style={{ paddingBottom: sp.xl }}>
                <Syne size={14} style={{ color: t.textMute, textTransform: 'uppercase', paddingHorizontal: sp.lg, marginBottom: sp.sm, letterSpacing: 1 }}>People</Syne>
                {peopleLoading ? (
                  <View style={{ paddingHorizontal: sp.lg, paddingVertical: 8 }}>
                    <Sans size={13} color={t.textDim}>Searching people...</Sans>
                  </View>
                ) : results.people.length === 0 ? (
                  <View style={{ paddingHorizontal: sp.lg, paddingVertical: 8 }}>
                    <Sans size={13} color={t.textDim}>No people found.</Sans>
                  </View>
                ) : (
                  results.people.map((p) => (
                    <Pressable key={p.id} onPress={() => navigation.navigate('UserDetails', { userUid: p.id })} style={{ flexDirection: 'row', paddingHorizontal: sp.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.surface }}>
                      <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: sp.md }}>
                        <Text style={{ fontSize: 16 }}>{(p.name || p.username || 'U').slice(0, 1).toUpperCase()}</Text>
                      </View>
                      <View style={{ flex: 1, justifyContent: 'center' }}>
                        <Syne size={15} style={{ color: t.text, marginBottom: 2 }} numberOfLines={1}>{p.name || 'Member'}</Syne>
                        <Sans size={13} color={t.textDim}>
                          @{p.username || 'member'}{p.city ? ` · ${p.city}` : ''}
                        </Sans>
                      </View>
                    </Pressable>
                  ))
                )}
              </View>
            )}

            {/* Outings Results */}
            {(activeFilter === 'All' || activeFilter === 'Outings') && results.outings.length > 0 && (
              <View style={{ paddingBottom: sp.xl }}>
                <Syne size={14} style={{ color: t.textMute, textTransform: 'uppercase', paddingHorizontal: sp.lg, marginBottom: sp.sm, letterSpacing: 1 }}>Outings</Syne>
                {results.outings.map(o => {
                  const activityObj = ACTIVITIES.find(a => a.id === o.activity);
                  const mth = MONTH_SHORT[new Date(o.date).getMonth()];
                  const dt = new Date(o.date).getDate();
                  return (
                    <Pressable key={o.id} onPress={() => navigation.navigate('OutingDetails', { outingId: o.id })} style={{ flexDirection: 'row', paddingHorizontal: sp.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.surface }}>
                      <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: sp.md }}>
                        <Text style={{ fontSize: 20 }}>{activityObj?.emoji}</Text>
                      </View>
                      <View style={{ flex: 1, justifyContent: 'center' }}>
                        <Syne size={15} style={{ color: t.text, marginBottom: 2 }} numberOfLines={1}>{o.title}</Syne>
                        <Sans size={13} color={t.textDim}>{o.location}</Sans>
                      </View>
                      <View style={{ justifyContent: 'center', alignItems: 'flex-end' }}>
                        <Sans size={12} weight="700" color={t.text}>{mth} {dt}</Sans>
                        <Sans size={11} color={t.textMute}>{o.time}</Sans>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Groups Results */}
            {(activeFilter === 'All' || activeFilter === 'Groups') && results.groups.length > 0 && (
              <View style={{ paddingBottom: sp.xl }}>
                <Syne size={14} style={{ color: t.textMute, textTransform: 'uppercase', paddingHorizontal: sp.lg, marginBottom: sp.sm, letterSpacing: 1 }}>Groups</Syne>
                {results.groups.map(g => {
                  const activityObj = ACTIVITIES.find(a => a.id === g.activity);
                  return (
                    <Pressable key={g.id} onPress={() => navigation.navigate('GroupDetails', { groupId: g.id })} style={{ flexDirection: 'row', paddingHorizontal: sp.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.surface }}>
                      <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: sp.md }}>
                        <Text style={{ fontSize: 20 }}>{activityObj?.emoji}</Text>
                      </View>
                      <View style={{ flex: 1, justifyContent: 'center' }}>
                        <Syne size={15} style={{ color: t.text, marginBottom: 2 }} numberOfLines={1}>{g.name}</Syne>
                        <Sans size={13} color={t.textDim}>{g.members} Members</Sans>
                      </View>
                      <View style={{ justifyContent: 'center' }}>
                        <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: t.text }}>
                          <Sans size={12} weight="700" color={t.bg}>View</Sans>
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Empty State */}
            {results.outings.length === 0 && results.groups.length === 0 && results.people.length === 0 && !peopleLoading && (
              <View style={{ padding: sp.xl, alignItems: 'center', marginTop: 40 }}>
                <Text style={{ fontSize: 40, marginBottom: 12 }}>👻</Text>
                <Syne size={18} style={{ color: t.text, marginBottom: 4 }}>No Results</Syne>
                <Sans size={14} color={t.textDim} style={{ textAlign: 'center' }}>We couldn't find items matching "{query}". Try adjusting your filters.</Sans>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

