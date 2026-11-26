import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { Syne, Sans } from '../components/Wordmark';
import { useAppStore } from '../store/appStore';
import { useOutingInvitations } from '../services/outingAttendance';
import { usePeopleSearch } from '../services/usePeopleSearch';
import { useActivityCatalog } from '../services/activityService';
import { useOutingClock } from '../services/useOutingClock';
import { canBrowseOuting } from '../services/outingDiscovery';
import { searchScore } from '../services/searchScore';

const filters = ['All', 'Outings', 'Groups', 'People'] as const;
type Filter = (typeof filters)[number];
type Row = {
  id: string | number;
  type: Exclude<Filter, 'All'>;
  title: string;
  detail: string;
  score: number;
  order: number;
};

export function SearchOverlayScreen({ navigation }: any) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const now = useOutingClock();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const outings = useAppStore(s => s.outings);
  const groups = useAppStore(s => s.groups);
  const interests = useAppStore(s => s.profile.activities);
  const uid = useAppStore(s => s.currentUserUid);
  const userId = useAppStore(s => s.currentUserId);
  const attendance = useAppStore(s => s.outingParticipants);
  const sync = useAppStore(s => s.syncBackendData);
  const invites = useOutingInvitations();
  const catalog = useActivityCatalog(
    [...outings, ...groups].map(item => item.activity),
  );
  const term = query.trim().replace(/^@/, '');
  const showPeople = filter === 'All' || filter === 'People';
  const { peopleResults, peopleLoading, peopleError } = usePeopleSearch(
    showPeople ? term : '',
    uid,
    reload,
  );

  const rows = useMemo(() => {
    const items: Row[] = [];
    const labels = new Map(catalog.map(a => [a.id, a.label]));
    if (filter === 'All' || filter === 'Outings') {
      for (const o of outings) {
        const date = new Date(o.date + 'T' + o.time);
        if (
          !(date.getTime() >= now) ||
          !(invites.has(o.id) || canBrowseOuting(o, userId, attendance[o.id]?.[userId]))
        )
          continue;
        const score = searchScore(
          term,
          o.title,
          [o.group, o.location, labels.get(o.activity)].join(' '),
        );
        if (score >= 0)
          items.push({
            id: o.id,
            type: 'Outings',
            title: o.title,
            detail: [
              o.location,
              date.toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              }),
            ]
              .filter(Boolean)
              .join(' · '),
            score: term ? score : Number(interests.includes(o.activity)),
            order: date.getTime(),
          });
      }
    }
    if (filter === 'Groups' || (filter === 'All' && term)) {
      for (const g of groups) {
        const score = searchScore(term, g.name, labels.get(g.activity));
        if (score >= 0)
          items.push({
            id: g.id,
            type: 'Groups',
            title: g.name,
            detail: [
              labels.get(g.activity),
              g.members + (g.members === 1 ? ' member' : ' members'),
            ]
              .filter(Boolean)
              .join(' · '),
            score,
            order: -g.members,
          });
      }
    }
    if (term.length >= 2 && showPeople)
      for (const p of peopleResults) {
        const name = p.name || p.username || 'Member';
        const score = Math.max(
          searchScore(
            term,
            name,
            [p.city, p.username, p.bio, ...p.activities].join(' '),
          ),
          searchScore(term, p.username || ''),
        );
        if (score >= 0)
          items.push({
            id: p.id,
            type: 'People',
            title: name,
            detail: [p.username && '@' + p.username, p.city]
              .filter(Boolean)
              .join(' · '),
            score,
            order: 0,
          });
      }
    return items.sort(
      (a, b) =>
        b.score - a.score ||
        a.type.localeCompare(b.type) ||
        a.order - b.order ||
        a.title.localeCompare(b.title),
    );
  }, [
    catalog,
    filter,
    outings,
    groups,
    term,
    now,
    invites,
    attendance,
    userId,
    interests,
    showPeople,
    peopleResults,
  ]);

  const open = (item: Row) => {
    if (item.type === 'People')
      navigation.navigate('UserDetails', { userUid: item.id });
    else if (item.type === 'Groups')
      navigation.navigate('GroupDetails', { groupId: item.id });
    else navigation.navigate('OutingDetails', { outingId: item.id });
  };
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.bg,
        paddingTop: Math.max(16, insets.top),
      }}
    >
      <View style={{ paddingHorizontal: 20, gap: 14, paddingBottom: 12 }}>
        <Syne size={28} style={{ color: t.text }}>
          Search
        </Syne>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            borderColor: t.border,
            borderWidth: 1,
            backgroundColor: t.surface,
            paddingHorizontal: 12,
          }}
        >
          <TextInput
            accessibilityLabel="Search Outing"
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            placeholder="People, outings, groups or places"
            placeholderTextColor={t.textMute}
            style={{ flex: 1, height: 48, color: t.text, fontSize: 16 }}
          />
          {!!query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setQuery('')}
              hitSlop={10}
            >
              <Text style={{ color: t.text, fontSize: 22 }}>×</Text>
            </Pressable>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {filters.map(f => (
            <Pressable
              key={f}
              accessibilityRole="tab"
              accessibilityState={{ selected: f === filter }}
              onPress={() => setFilter(f)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: f === filter ? t.text : t.surface,
                borderRadius: 16,
              }}
            >
              <Sans size={13} color={f === filter ? t.bg : t.text}>
                {f}
              </Sans>
            </Pressable>
          ))}
        </View>
      </View>
      <FlatList
        data={rows}
        keyExtractor={r => r.type + ':' + r.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshing={refreshing}
        onRefresh={async () => {
          setRefreshing(true);
          setReload(n => n + 1);
          try {
            await sync({ force: true });
          } finally {
            setRefreshing(false);
          }
        }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 20, paddingVertical: 8 }}>
            <Sans size={13} color={t.textMute}>
              {term
                ? 'Search results'
                : filter === 'Groups'
                ? 'Your groups'
                : filter === 'People'
                ? 'Find people'
                : 'Upcoming outings'}
            </Sans>
            {showPeople && peopleError ? (
              <Sans size={13} color={t.danger}>
                {peopleError}
              </Sans>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={{ padding: 20 }}>
            <Sans size={15} color={t.textSub}>
              {peopleLoading
                ? 'Searching…'
                : filter === 'People' && term.length < 2
                ? 'Enter at least two characters.'
                : term
                ? 'No matches.'
                : 'Nothing here yet.'}
            </Sans>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => open(item)}
            style={{
              paddingHorizontal: 20,
              paddingVertical: 14,
              borderBottomWidth: 1,
              borderBottomColor: t.border,
              gap: 4,
            }}
          >
            <Sans size={11} color={t.textMute}>
              {item.type === 'People'
                ? 'Person'
                : item.type === 'Groups'
                ? 'Group'
                : 'Outing'}
            </Sans>
            <Syne size={18} style={{ color: t.text }}>
              {item.title}
            </Syne>
            {!!item.detail && (
              <Sans size={14} color={t.textSub}>
                {item.detail}
              </Sans>
            )}
          </Pressable>
        )}
      />
    </View>
  );
}
