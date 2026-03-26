import React, { useMemo, useState } from 'react';
import { View, TextInput, Pressable, ScrollView, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { Syne, Sans } from '../components/Wordmark';
import { sp } from '../theme/tokens';
import { ACTIVITIES, PEOPLE, GROUPS, MONTH_SHORT } from '../data/mock';
import { useAppStore } from '../store/appStore';

type FilterType = 'All' | 'Outings' | 'Groups' | 'People';

export function SearchOverlayScreen({ navigation }: any) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterType>('All');
  
  const currentUserId = useAppStore((s) => s.currentUserId);
  const outings = useAppStore((s) => s.outings);
  const canSeeOuting = useAppStore((s) => s.canSeeOuting);
  const isFriend = useAppStore((s) => s.isFriend);

  const currentUser = PEOPLE.find(p => p.id === currentUserId);
  const myActivities = useMemo(() => currentUser?.activities || [], [currentUser]);

  const normalized = query.trim().toLowerCase();

  const results = useMemo(() => {
    // Score & Filter People
    const people = PEOPLE.filter((p) => {
      if (p.id === currentUserId) return false;
      if (!normalized) return true;
      return p.name.toLowerCase().includes(normalized) || p.bio.toLowerCase().includes(normalized) || p.activities.some(a => a.includes(normalized));
    }).map(p => {
      let score = 0;
      if (isFriend(p.id)) score += 50;
      const shared = p.activities.filter(a => myActivities.includes(a)).length;
      score += shared * 10;
      score += p.sessions * 0.1;
      return { ...p, score };
    }).sort((a, b) => b.score - a.score);

    // Score & Filter Groups
    const groups = GROUPS.filter((g) => {
      if (!normalized) return true;
      return g.name.toLowerCase().includes(normalized) || g.activity.toLowerCase().includes(normalized);
    }).sort((a, b) => b.members - a.members);

    // Score & Filter Outings
    const outingItems = outings.filter((o) => {
      if (!canSeeOuting(o.id, currentUserId)) return false;
      if (!normalized) return true;
      return o.title.toLowerCase().includes(normalized) || o.location.toLowerCase().includes(normalized) || o.group.toLowerCase().includes(normalized);
    }).map(o => {
      const daysAway = Math.max(0, (new Date(`${o.date}T${o.time}`).getTime() - Date.now()) / 86400000);
      let score = 100 - daysAway; // Sooner is better
      if (myActivities.includes(o.activity)) score += 20; // Activity Affinity
      return { ...o, score };
    }).sort((a, b) => b.score - a.score);

    return { people, groups, outings: outingItems };
  }, [canSeeOuting, currentUserId, isFriend, myActivities, normalized, outings]);

  // Derived Top Match
  let topMatch: any = null;
  let topMatchType: 'person' | 'group' | 'outing' | null = null;
  if (normalized) {
    const topPerson = results.people[0];
    const topGroup = results.groups[0];
    const topOuting = results.outings[0];
    
    // Simple heuristic for "Top Result"
    if (topOuting && (!topGroup || topOuting.score > 50) && (!topPerson || topOuting.score > topPerson.score)) {
      topMatch = topOuting;
      topMatchType = 'outing';
    } else if (topGroup && (!topPerson || topGroup.members > 20)) {
      topMatch = topGroup;
      topMatchType = 'group';
    } else if (topPerson) {
      topMatch = topPerson;
      topMatchType = 'person';
    }
  }

  const suggestedOutings = results.outings.slice(0, 5);
  const suggestedPeople = results.people.filter(p => !isFriend(p.id)).slice(0, 6);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* Dynamic Header */}
      <View style={{ paddingTop: Math.max(insets.top, sp.md), paddingBottom: sp.md, backgroundColor: t.surfaceHigh, borderBottomWidth: 1, borderBottomColor: t.border }}>
        
        {/* Title & Actions */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: sp.lg, marginBottom: sp.lg }}>
          <Syne size={28} style={{ color: t.text }}>Discover</Syne>
          <Pressable onPress={() => navigation.goBack()} style={{ padding: 8, backgroundColor: t.surface, borderRadius: 20 }}>
            <Syne size={14} style={{ color: t.textMute }}>Close</Syne>
          </Pressable>
        </View>

        {/* Global Activity Map Entry Button (What User Asked For) */}
        {!normalized && (
          <Pressable 
            onPress={() => navigation.navigate('GlobalActivity')}
            style={{ 
              marginHorizontal: sp.lg, marginBottom: sp.lg, backgroundColor: t.accent, borderRadius: 16, padding: sp.md, 
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              shadowColor: t.accent, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 5
            }}
          >
            <View style={{ flex: 1 }}>
              <Syne size={18} style={{ color: t.bg, marginBottom: 4 }}>See Global Activity</Syne>
              <Sans size={13} weight="600" color={t.bg} style={{ opacity: 0.8 }}>Explore the interactive map of live events.</Sans>
            </View>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 20 }}>🗺️</Text>
            </View>
          </Pressable>
        )}

        {/* Search Input Engine */}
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

        {/* Algorithm Filters */}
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

      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        {!normalized ? (
          <>
            {/* Default State: Engine Recommendations */}
            
            {/* Outings Based on Affinity */}
            <View style={{ paddingVertical: sp.xl }}>
              <Syne size={18} style={{ color: t.text, paddingHorizontal: sp.lg, marginBottom: sp.sm }}>Suggested For You</Syne>
              <Sans size={13} color={t.textDim} style={{ paddingHorizontal: sp.lg, marginBottom: sp.md }}>Based on your {myActivities[0]} activity.</Sans>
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

            {/* People Discovery (Card Scroller) */}
            <View style={{ paddingBottom: sp.xl }}>
              <Syne size={18} style={{ color: t.text, paddingHorizontal: sp.lg, marginBottom: sp.sm }}>People You May Know</Syne>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: sp.lg, gap: 12 }}>
                {suggestedPeople.map(person => (
                  <Pressable key={person.id} onPress={() => navigation.navigate('UserDetails', { userId: person.id })} style={{ width: 140, backgroundColor: t.surface, borderRadius: 20, padding: sp.md, alignItems: 'center', borderWidth: 1, borderColor: t.border }}>
                    <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginBottom: sp.sm }}>
                      <Sans size={24} weight="700" color={t.text}>{person.avatar}</Sans>
                    </View>
                    <Syne size={15} style={{ color: t.text, marginBottom: 4, textAlign: 'center' }} numberOfLines={1}>{person.name}</Syne>
                    <Sans size={12} color={t.textDim} style={{ textAlign: 'center', marginBottom: sp.md }}>{person.sessions} sessions</Sans>
                    <View style={{ backgroundColor: t.surfaceHigh, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 12, width: '100%', alignItems: 'center' }}>
                      <Sans size={12} weight="700" color={t.text}>Connect</Sans>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </>
        ) : (
          <View style={{ paddingTop: sp.md }}>
            {/* Actively Searching State */}

            {/* Algorithm Top Match Hero */}
            {activeFilter === 'All' && topMatch && (
              <View style={{ paddingHorizontal: sp.lg, paddingBottom: sp.xl }}>
                <Syne size={14} style={{ color: t.accent, textTransform: 'uppercase', marginBottom: sp.sm, letterSpacing: 1 }}>Top Match</Syne>
                <Pressable 
                  onPress={() => {
                    if (topMatchType === 'person') navigation.navigate('UserDetails', { userId: topMatch.id });
                    if (topMatchType === 'outing') navigation.navigate('OutingDetails', { outingId: topMatch.id });
                    if (topMatchType === 'group') navigation.navigate('GroupDetails', { groupId: topMatch.id }); // Assuming it exists
                  }}
                  style={{ backgroundColor: t.surface, borderRadius: 20, padding: sp.md, borderWidth: 1, borderColor: t.accent, flexDirection: 'row', alignItems: 'center' }}
                >
                  <View style={{ width: 56, height: 56, borderRadius: topMatchType === 'person' ? 28 : 16, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: sp.md }}>
                    <Text style={{ fontSize: 24 }}>
                      {topMatchType === 'person' ? <Sans size={20} weight="700" color={t.text}>{topMatch.avatar}</Sans> : ACTIVITIES.find(a => a.id === topMatch.activity)?.emoji || '📍'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Syne size={18} style={{ color: t.text, marginBottom: 4 }}>{topMatchType === 'person' ? topMatch.name : (topMatch.title || topMatch.name)}</Syne>
                    <Sans size={13} color={t.textDim}>
                      {topMatchType === 'person' ? `${topMatch.sessions} global sessions` : topMatchType === 'group' ? `${topMatch.members} Members` : `${topMatch.location}`}
                    </Sans>
                  </View>
                  <View style={{ backgroundColor: t.accent, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 }}>
                    <Sans size={12} weight="700" color={t.bg}>View</Sans>
                  </View>
                </Pressable>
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
                    <Pressable key={g.id} style={{ flexDirection: 'row', paddingHorizontal: sp.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.surface }}>
                      <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: sp.md }}>
                        <Text style={{ fontSize: 20 }}>{activityObj?.emoji}</Text>
                      </View>
                      <View style={{ flex: 1, justifyContent: 'center' }}>
                        <Syne size={15} style={{ color: t.text, marginBottom: 2 }} numberOfLines={1}>{g.name}</Syne>
                        <Sans size={13} color={t.textDim}>{g.members} Members</Sans>
                      </View>
                      <View style={{ justifyContent: 'center' }}>
                         <Pressable style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: t.text }}>
                          <Sans size={12} weight="700" color={t.bg}>Join</Sans>
                        </Pressable>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* People Results */}
            {(activeFilter === 'All' || activeFilter === 'People') && results.people.length > 0 && (
              <View style={{ paddingBottom: sp.xl }}>
                <Syne size={14} style={{ color: t.textMute, textTransform: 'uppercase', paddingHorizontal: sp.lg, marginBottom: sp.sm, letterSpacing: 1 }}>People</Syne>
                {results.people.map(person => (
                  <Pressable key={person.id} onPress={() => navigation.navigate('UserDetails', { userId: person.id })} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: sp.lg, paddingVertical: 12 }}>
                    <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                      <Sans size={16} weight="700" color={t.text}>{person.avatar}</Sans>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Syne size={16} style={{ color: t.text }}>{person.name}</Syne>
                      <Sans size={13} color={t.textDim}>{person.sessions} global sessions</Sans>
                    </View>
                    <Pressable style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: isFriend(person.id) ? t.surface : t.surfaceHigh }}>
                      <Sans size={12} weight="700" color={t.text}>{isFriend(person.id) ? 'Added' : 'Add'}</Sans>
                    </Pressable>
                  </Pressable>
                ))}
              </View>
            )}

            {/* Empty State */}
            {results.people.length === 0 && results.outings.length === 0 && results.groups.length === 0 && (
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
