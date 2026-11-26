import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { outingVenue } from '../services/outingVenue';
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
  activity?: string;
  glyph?: string;
  avatar?: string;
  venue?: string;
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
    const activities = new Map(catalog.map(a => [a.id, a]));
    const labels = new Map(catalog.map(a => [a.id, a.label]));
    if (filter === 'All' || filter === 'Outings') {
      for (const o of outings) {
        const date = new Date(o.date + 'T' + o.time);
        if (
          !(date.getTime() >= now) ||
          !(
            invites.has(o.id) ||
            canBrowseOuting(o, userId, attendance[o.id]?.[userId])
          )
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
            activity: labels.get(o.activity),
            venue: outingVenue(o.location || '').label,
            detail: [
              outingVenue(o.location || '').label,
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
            glyph: activities.get(g.activity)?.emoji,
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
            avatar: p.avatar_url || undefined,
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
  const featured =
    !term && (filter === 'All' || filter === 'Outings') ? rows[0] : undefined;
  const rest = featured ? rows.slice(1) : rows;
  const topics = featured
    ? [
        ...new Set(rows.map(r => r.activity).filter((x): x is string => !!x)),
      ].slice(0, 6)
    : [];
  const title = term
    ? 'Matches'
    : filter === 'Groups'
    ? 'Your groups'
    : filter === 'People'
    ? 'Find people'
    : 'Coming up';
  const sectionTitle = (
    <Syne size={20} style={{ color: t.text }}>
      {title}
    </Syne>
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.bg,
        paddingTop: Math.max(12, insets.top),
      }}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 4, gap: 14 }}>
        <Syne size={38} style={{ color: t.text, letterSpacing: -1.8 }}>
          Discover
        </Syne>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: t.surfaceHigh,
            borderRadius: 14,
            paddingHorizontal: 14,
          }}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
            <Circle
              cx={10}
              cy={10}
              r={6.5}
              stroke={t.textSub}
              strokeWidth={1.8}
              fill="none"
            />
            <Path
              d="m15 15 5 5"
              stroke={t.textSub}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
          </Svg>
          <TextInput
            accessibilityLabel="Search Outing"
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Search people, plans and places"
            placeholderTextColor={t.textMute}
            returnKeyType="search"
            style={{
              flex: 1,
              height: 48,
              color: t.text,
              fontFamily: 'DMSans_1',
              fontSize: 15,
              padding: 0,
            }}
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
        <View
          style={{
            flexDirection: 'row',
            borderBottomWidth: 1,
            borderColor: t.border,
          }}
        >
          {filters.map(f => (
            <Pressable
              key={f}
              accessibilityRole="tab"
              accessibilityState={{ selected: f === filter }}
              onPress={() => setFilter(f)}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderBottomWidth: 3,
                borderColor: f === filter ? t.accent : 'transparent',
              }}
            >
              <Sans
                size={14}
                weight={f === filter ? '700' : '500'}
                color={f === filter ? t.text : t.textMute}
              >
                {f}
              </Sans>
            </Pressable>
          ))}
        </View>
      </View>
      <FlatList
        data={rest}
        keyExtractor={r => r.type + ':' + r.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 36 }}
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
          <View>
            {featured && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Open ' + featured.title}
                onPress={() => open(featured)}
                style={({ pressed }) => ({
                  marginHorizontal: 20,
                  marginTop: 20,
                  backgroundColor: t.invBg,
                  borderRadius: 18,
                  padding: 18,
                  opacity: pressed ? 0.86 : 1,
                })}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Sans size={13} color={t.inv}>
                      {featured.activity || 'Outing'}
                    </Sans>
                    <Syne
                      size={26}
                      numberOfLines={3}
                      style={{ color: t.inv, marginVertical: 9 }}
                    >
                      {featured.title}
                    </Syne>
                    <Sans size={13} color={t.inv} numberOfLines={2}>
                      {[
                        featured.venue,
                        new Date(featured.order).toLocaleTimeString(undefined, {
                          hour: 'numeric',
                          minute: '2-digit',
                        }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Sans>
                  </View>
                  <View
                    style={{
                      alignItems: 'center',
                      minWidth: 74,
                      paddingLeft: 14,
                      borderLeftWidth: 1,
                      borderColor: t.textMute,
                    }}
                  >
                    <Syne size={40} style={{ color: t.inv }}>
                      {new Date(featured.order).getDate()}
                    </Syne>
                    <Sans size={15} weight="700" color={t.inv}>
                      {new Date(featured.order).toLocaleDateString(undefined, {
                        month: 'short',
                      })}
                    </Sans>
                  </View>
                </View>
              </Pressable>
            )}
            {topics.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  paddingHorizontal: 20,
                  paddingTop: 12,
                  gap: 8,
                }}
              >
                {topics.map(activity => (
                  <Pressable
                    key={activity}
                    onPress={() => setQuery(activity)}
                    accessibilityRole="button"
                    style={{
                      paddingHorizontal: 14,
                      minHeight: 40,
                      justifyContent: 'center',
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: t.border,
                    }}
                  >
                    <Sans size={13} color={t.textSub}>
                      {activity}
                    </Sans>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {(rest.length > 0 || !featured) && (
              <View
                style={{
                  paddingHorizontal: 20,
                  paddingTop: 22,
                  paddingBottom: 4,
                }}
              >
                {sectionTitle}
              </View>
            )}
            {showPeople && peopleError ? (
              <Sans
                size={13}
                color={t.danger}
                style={{ paddingHorizontal: 20 }}
              >
                {peopleError}
              </Sans>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          featured ? null : (
            <View
              style={{ paddingHorizontal: 20, paddingVertical: 16, gap: 12 }}
            >
              <Sans size={15} color={t.textSub}>
                {peopleLoading
                  ? 'Searching…'
                  : filter === 'People' && term.length < 2
                  ? 'Enter a name or @username.'
                  : term
                  ? 'No matches. Try another name or place.'
                  : filter === 'Groups'
                  ? 'No groups yet.'
                  : 'No upcoming outings yet.'}
              </Sans>
              {!term && (filter === 'All' || filter === 'Outings') && (
                <Pressable
                  onPress={() => navigation.navigate('CreateOuting')}
                  accessibilityRole="button"
                >
                  <Sans size={15} weight="700" color={t.accent}>
                    Create an outing
                  </Sans>
                </Pressable>
              )}
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => open(item)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              paddingHorizontal: 20,
              paddingVertical: 13,
              backgroundColor: pressed ? t.surfaceHigh : t.bg,
            })}
          >
            <View
              style={{
                width: 48,
                height: 52,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: t.surfaceHigh,
                borderRadius: item.type === 'People' ? 26 : 10,
                overflow: 'hidden',
              }}
            >
              {item.type === 'Outings' ? (
                <>
                  <Sans size={10} color={t.textSub}>
                    {new Date(item.order).toLocaleDateString(undefined, {
                      month: 'short',
                    })}
                  </Sans>
                  <Syne size={21} style={{ color: t.text }}>
                    {new Date(item.order).getDate()}
                  </Syne>
                </>
              ) : item.avatar ? (
                <Image
                  source={{ uri: item.avatar }}
                  style={{ width: 48, height: 52 }}
                />
              ) : (
                <Syne size={19} style={{ color: t.text }}>
                  {item.glyph || item.title.slice(0, 1)}
                </Syne>
              )}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Syne size={17} numberOfLines={2} style={{ color: t.text }}>
                {item.title}
              </Syne>
              <Sans size={13} numberOfLines={1} color={t.textMute}>
                {item.type === 'Outings'
                  ? [item.venue, item.activity].filter(Boolean).join(' · ')
                  : item.detail}
              </Sans>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}
