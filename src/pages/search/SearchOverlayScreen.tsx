import { socialProofLabel, useOutingSocialProof, useProofViewport } from '../../features/outings/useOutingSocialProof.ts';
import { outingStart } from '../../features/outings/outingSchedule.ts';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { ActivityBubblePicker } from '../../components/ActivityBubblePicker.tsx';
import { PlaceLink } from '../../components/PlaceLink.tsx';
import { LoadingPlaceholder } from '../../components/LoadingPlaceholder.tsx';
import { normalizeMediaUrl, stableUserIdFromUuid, useAppStore } from '../../store/appStore.ts';
import { applySocialAction } from '../../features/people/socialService.ts';
import { usePeopleSuggestions } from '../../features/people/usePeopleSuggestions.ts';
import { usePeopleSearch } from '../../features/people/usePeopleSearch.ts';
import { useActivityCatalog } from '../../features/activities/activityService.ts';
import { useOutingClock } from '../../features/outings/useOutingClock.ts';
import { canBrowseOuting } from '../../features/outings/outingDiscovery.ts';
import { searchScore } from '../../lib/searchScore.ts';
import { useOutingSearch } from '../../features/outings/useOutingSearch.ts';

const filters = ['All', 'Outings', 'Groups', 'People'] as const;
type Filter = (typeof filters)[number];
type Row = {
  id: string | number;
  kind: 'People' | 'Groups' | 'Outings';
  title: string;
  detail: string;
  venue?: string;
  avatar?: string;
  score: number;
  time?: number;
  remote?: boolean;
};

function PersonFollowButton({ owner, targetUid }: { owner?: string | null; targetUid: string }) {
  const { t } = useTheme();
  const [busy, setBusy] = useState(false);
  const followState = useAppStore(s => s.getFollowState(stableUserIdFromUuid(targetUid)));
  if (!owner || owner === targetUid) return null;
  const active = followState === 'following' || followState === 'requested';
  const label = busy ? 'Saving…' : followState === 'following' ? 'Following' : followState === 'requested' ? 'Requested' : 'Follow';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, selected: active }}
      disabled={busy}
      onPress={e => {
        e.stopPropagation();
        if (busy) return;
        setBusy(true);
        const action = followState === 'following' || followState === 'requested' ? 'unfollow' : 'follow';
        void applySocialAction(owner, targetUid, action).finally(() => setBusy(false));
      }}
      style={{
        minHeight: 36,
        minWidth: 84,
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 2,
        borderBottomWidth: 3.5,
        borderColor: t.borderHi,
        backgroundColor: active ? t.surface : t.invBg,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Sans size={12} weight="700" color={active ? t.text : t.inv}>
        {label}
      </Sans>
    </Pressable>
  );
}

function PersonAvatar({ name, url }: { name: string; url?: string }) {
  const { t } = useTheme();
  const [failed, setFailed] = useState('');
  const uri = normalizeMediaUrl(url);
  const parts = name.trim().split(/\s+/u);
  const initials = (Array.from(parts[0])[0] || '') + (parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : '');
  return (
    <View
      style={{
        width: 46,
        height: 46,
        borderRadius: 23,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: t.surfaceHigh,
      }}
    >
      {uri.startsWith('https://') && failed !== uri ? (
        <Image
          source={{ uri }}
          style={{ width: 46, height: 46 }}
          onError={() => setFailed(uri)}
        />
      ) : (
        <Sans size={16} weight="700" color={t.textSub}>
          {initials.toUpperCase()}
        </Sans>
      )}
    </View>
  );
}

export function SearchOverlayScreen({ navigation }: any) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const now = useOutingClock();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [activity, setActivity] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const outings = useAppStore(s => s.outings);
  const groups = useAppStore(s => s.groups);
  const interests = useAppStore(s => s.profile.activities);
  const uid = useAppStore(s => s.session?.user?.id);
  const userId = useAppStore(s => s.currentUserId);
  const attendance = useAppStore(s => s.outingParticipants);
  const sync = useAppStore(s => s.syncBackendData);
  const catalog = useActivityCatalog(
    [...outings, ...groups].map(item => item.activity),
  );
  const labels = useMemo(() => new Map(catalog.map(a => [a.id, a])), [catalog]);
  const term = query.trim().replace(/^@/, '').toLowerCase();
  const peopleTab = filter === 'People';
  const includePeople = peopleTab || (filter === 'All' && !activity);
  const includeOutings = filter === 'All' || filter === 'Outings';
  const search = usePeopleSearch(term, includePeople && term ? uid : null, reload, true);
  const suggested = usePeopleSuggestions(includePeople && !term ? uid : null, {reload});
  const people = term ? search : {
    peopleResults: suggested.people, peopleLoading: suggested.loading,
    peopleError: suggested.error ? 'Could not load people. Try again.' : '',
    searchRequired: suggested.searchRequired,
  };
  const remote = useOutingSearch(
    includeOutings ? uid : null,
    term,
    activity,
    reload,
  );

  const rows = useMemo(() => {
    const list: Row[] = [];
    if (includeOutings && remote.enabled) {
      for (const o of remote.rows) {
        const date = new Date(o.start_time).getTime();
        if (date <= now) continue;
        list.push({
          id: o.id,
          kind: 'Outings',
          title: o.title,
          detail:
            o.activity_label || labels.get(o.activity_id)?.label || 'Outing',
          venue: o.location_name || undefined,
          time: date,
          remote: true,
          score: Math.max(0, searchScore(term, o.title, o.location_name || '')),
        });
      }
    } else if (includeOutings) {
      for (const o of outings) {
        const date = outingStart(o).getTime();
        if (
          !(date + 4 * 3600_000 >= now) ||
          (activity && o.activity !== activity) ||
          !canBrowseOuting(o, userId, attendance[o.id]?.[userId], uid)
        )
          continue;
        const type = labels.get(o.activity);
        const score = searchScore(
          term,
          o.title,
          [type?.label, type?.category, o.location].join(' '),
        );
        if (score >= 0)
          list.push({
            id: o.id,
            kind: 'Outings',
            title: o.title,
            detail: type?.label || 'Outing',
            venue: o.location,
            time: date,
            score: term ? score : Number(interests.includes(o.activity)),
          });
      }
    }
    if (filter === 'Groups' || (filter === 'All' && (term || activity))) {
      for (const g of groups) {
        if (activity && g.activity !== activity) continue;
        const type = labels.get(g.activity);
        const score = searchScore(
          term,
          g.name,
          [type?.label, type?.category].join(' '),
        );
        if (score >= 0)
          list.push({
            id: g.id,
            kind: 'Groups',
            title: g.name,
            detail: 'Group' + (type ? ' · ' + type.label : ''),
            score,
          });
      }
    }
    if (includePeople) {
      for (const [index, p] of people.peopleResults.entries()) {
        const name = p.name || p.username || 'Member';
        const score = term ? Math.max(searchScore(term, name), searchScore(term, p.username || '')) : 30 - index;
        if (score >= 0)
          list.push({
            id: p.id,
            kind: 'People',
            title: name,
            avatar: p.avatar_url || undefined,
            detail: ['sharedOutings' in p && p.sharedOutings > 0 &&
                (p.sharedOutings === 1 ? '1 outing together' : p.sharedOutings + ' outings together'),
              p.username && '@' + p.username, p.city]
              .filter(Boolean)
              .join(' · '),
            score,
          });
      }
    }
    return list.sort(
      (a, b) =>
        b.score - a.score ||
        (a.time ?? Infinity) - (b.time ?? Infinity) ||
        a.title.localeCompare(b.title),
    );
  }, [
    activity,
    attendance,
    filter,
    groups,
    includeOutings,
    includePeople,
    interests,
    labels,
    now,
    outings,
    people.peopleResults,
    remote.enabled,
    remote.rows,
    term,
    uid,
    userId,
  ]);

  const topics = useMemo(() => {
    const visible = outings.filter(
      o =>
        outingStart(o).getTime() + 4 * 3600_000 >= now &&
        canBrowseOuting(o, userId, attendance[o.id]?.[userId], uid),
    );
    return [
      ...new Set([
        ...interests,
        ...visible.map(o => o.activity),
        'coffee',
        'hiking',
        'football',
        'music',
      ]),
    ]
      .map(id => labels.get(id))
      .filter(a => !!a)
      .slice(0, 6);
  }, [attendance, interests, labels, now, outings, uid, userId]);
  const selectActivity = (id: string) => {
    setActivity(activity === id ? null : id);
    setPicking(false);
  };
  const open = (r: Row) => {
    if (r.kind === 'People')
      navigation.navigate('UserDetails', { userUid: r.id });
    else if (r.kind === 'Groups')
      navigation.navigate('GroupDetails', { groupId: r.id });
    else if (r.remote)
      navigation.navigate('SharedItem', { kind: 'outing', id: r.id });
    else navigation.navigate('OutingDetails', { outingId: r.id });
  };
  const feature =
    !term && !activity && includeOutings
      ? rows.find(r => r.kind === 'Outings')
      : undefined;
  const viewport = useProofViewport(rows.filter(row => row.kind === 'Outings').map(row => Number(row.id)));
  const counts = useOutingSocialProof(uid, feature ? [Number(feature.id), ...viewport.ids] : viewport.ids);
  const loading = remote.busy || (includePeople && people.peopleLoading);
  const error = remote.error || (includePeople && !!people.peopleError);
  const retry = () => {
    if (remote.error && !people.peopleError) remote.next();
    else setReload(n => n + 1);
  };
  const action = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ paddingVertical: 12 }}
    >
      <Sans size={14} weight="700" color={t.accent}>
        {label}
      </Sans>
    </Pressable>
  );
  const shortTime = (ms: number) =>
    new Date(ms).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: t.bg,
        paddingTop: Math.max(12, insets.top),
      }}
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 4, gap: 12 }}>
        <Syne size={34} style={{ color: t.text }}>
          Discover
        </Syne>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: 12,
            borderWidth: 2,
            borderBottomWidth: 3.5,
            borderColor: t.borderHi,
            paddingHorizontal: 14,
            backgroundColor: t.surface,
          }}
        >
          <Svg accessible={false} width={20} height={20} viewBox="0 0 24 24">
            <Circle
              cx={10}
              cy={10}
              r={6.5}
              fill="none"
              stroke={t.textSub}
              strokeWidth={1.8}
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
            maxLength={100}
            value={query}
            onChangeText={setQuery}
            placeholder={
              peopleTab ? 'Name or @username' : 'Activities, places, people…'
            }
            placeholderTextColor={t.textMute}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={{
              flex: 1,
              minHeight: 48,
              color: t.text,
              fontFamily: 'DMSans_1',
              fontSize: 15,
            }}
          />
          {!!query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setQuery('')}
              hitSlop={10}
            >
              <Sans color={t.textSub} size={22}>
                ×
              </Sans>
            </Pressable>
          )}
        </View>
        <View
          style={{
            flexDirection: 'row',
            borderBottomWidth: 2,
            borderColor: t.borderHi,
          }}
        >
          {filters.map(f => (
            <Pressable
              key={f}
              accessibilityRole="tab"
              accessibilityLabel={f}
              accessibilityState={{ selected: f === filter }}
              onPress={() => setFilter(f)}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderBottomWidth: 2.5,
                borderColor: f === filter ? t.borderHi : 'transparent',
              }}
            >
              <Sans
                size={14}
                weight="700"
                color={f === filter ? t.text : t.textMute}
              >
                {f}
              </Sans>
            </Pressable>
          ))}
        </View>
      </View>
      <FlatList
        onViewableItemsChanged={viewport.onViewableItemsChanged}
        data={feature ? rows.filter(r => r !== feature) : rows}
        keyExtractor={r => r.kind + ':' + r.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshing={refreshing}
        onRefresh={async () => {
          setRefreshing(true);
          try {
            setReload(n => n + 1);
            if (!remote.enabled && !peopleTab) await sync({ force: true });
          } finally {
            setRefreshing(false);
          }
        }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 20 }}>
            {!peopleTab && (
              <View style={{ paddingVertical: 8 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Syne size={17} style={{ color: t.text }}>
                    Activities
                  </Syne>
                  {action('Browse all', () => setPicking(true))}
                </View>
                <ScrollView
                  horizontal
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {(activity && labels.has(activity)
                    ? [labels.get(activity)!]
                    : topics
                  ).map(a => (
                    <Pressable
                      key={a.id}
                      accessibilityRole="button"
                      accessibilityLabel={a.label}
                      accessibilityState={{ selected: a.id === activity }}
                      onPress={() => selectActivity(a.id)}
                      style={{
                        minHeight: 38,
                        paddingHorizontal: 14,
                        justifyContent: 'center',
                        borderRadius: 8,
                        borderWidth: 2,
                        borderBottomWidth: 3.5,
                        borderColor: t.borderHi,
                        backgroundColor:
                          a.id === activity ? t.invBg : t.surface,
                      }}
                    >
                      <Sans
                        size={13}
                        weight="700"
                        color={a.id === activity ? t.inv : t.text}
                      >
                        {a.label}
                        {a.id === activity ? '  ×' : ''}
                      </Sans>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
            {feature && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Open ' + feature.title}
                onPress={() => open(feature)}
                style={{
                  flexDirection: 'row',
                  gap: 12,
                  marginTop: 12,
                  padding: 16,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderBottomWidth: 3,
                  borderColor: t.borderHi,
                  backgroundColor: t.surface,
                }}
              >
                <View style={{ flex: 1, gap: 6 }}>
                  <Sans size={12} weight="700" color={t.accent}>
                    {feature.detail}
                  </Sans>
                  <Syne size={22} style={{ color: t.text }}>
                    {feature.title}
                  </Syne>
                  {!!counts.get(Number(feature.id)) && (
                    <Sans size={12} color={t.textSub}>
                      {socialProofLabel(counts.get(Number(feature.id)))}
                    </Sans>
                  )}
                  {feature.venue && (
                    <PlaceLink value={feature.venue} color={t.textSub} />
                  )}
                  <Sans size={12} color={t.textDim}>
                    {shortTime(feature.time!)}
                  </Sans>
                </View>
                <View
                  style={{
                    minWidth: 54,
                    alignSelf: 'flex-start',
                    alignItems: 'center',
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: t.border,
                    backgroundColor: t.surfaceHigh,
                  }}
                >
                  <Syne size={28} style={{ color: t.text }}>
                    {new Date(feature.time!).getDate()}
                  </Syne>
                  <Sans size={12} weight="700" color={t.textSub}>
                    {new Date(feature.time!).toLocaleDateString(undefined, {
                      month: 'short',
                    }).toUpperCase()}
                  </Sans>
                </View>
              </Pressable>
            )}
            {(!feature || rows.length > 1) && (
              <Syne
                size={20}
                style={{ color: t.text, marginTop: 20, marginBottom: 4 }}
              >
                {peopleTab
                  ? term || people.searchRequired ? 'People' : 'People for you'
                  : activity
                  ? labels.get(activity)?.label
                  : term
                  ? 'Search results'
                  : filter === 'Groups'
                  ? 'Your groups'
                  : 'Discover'}
              </Syne>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Open ' + item.title}
            onPress={() => open(item)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginHorizontal: 18,
              marginBottom: 10,
              padding: 14,
              borderRadius: 14,
              borderWidth: 1.5,
              borderBottomWidth: 3,
              borderColor: t.borderHi,
              backgroundColor: t.surface,
              gap: 12,
            }}
          >
            {item.kind === 'People' ? (
              <PersonAvatar name={item.title} url={item.avatar} />
            ) : item.time ? (
              <View
                style={{
                  width: 46,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: t.border,
                  backgroundColor: t.surfaceHigh,
                  alignItems: 'center',
                  paddingVertical: 5,
                }}
              >
                <Sans size={10} weight="700" color={t.textSub}>
                  {new Date(item.time).toLocaleDateString(undefined, {
                    month: 'short',
                  }).toUpperCase()}
                </Sans>
                <Syne size={18} style={{ color: t.text }}>
                  {new Date(item.time).getDate()}
                </Syne>
              </View>
            ) : null}
            <View style={{ flex: 1, gap: 3 }}>
              <Syne size={16} numberOfLines={2} style={{ color: t.text }}>
                {item.title}
              </Syne>
              <Sans size={13} color={t.textSub}>
                {[item.detail, item.time && shortTime(item.time), item.kind === 'Outings' && socialProofLabel(counts.get(Number(item.id)))]
                  .filter(Boolean)
                  .join(' · ')}
              </Sans>
              {!!item.venue && (
                <PlaceLink value={item.venue} size={13} color={t.textSub} />
              )}
            </View>
            {item.kind === 'People' && (
              <PersonFollowButton owner={uid} targetUid={String(item.id)} />
            )}
          </Pressable>
        )}
        ListEmptyComponent={
          !feature && !loading && !error ? (
            <View style={{ paddingHorizontal: 20, paddingVertical: 16 }}>
              <Sans size={15} color={t.textSub}>
                {peopleTab && (term.length === 1 || people.searchRequired)
                  ? 'Enter at least two characters of a name or username.'
                  : peopleTab
                  ? term ? 'No people matched this name or username.' : 'No people to suggest yet.'
                  : activity
                  ? 'No matches for this activity.'
                  : term
                  ? 'No matches. Try another name, activity or place.'
                  : filter === 'Groups'
                  ? 'No groups yet.'
                  : 'No upcoming outings yet.'}
              </Sans>
              {!!activity &&
                !peopleTab &&
                action('Clear activity', () => setActivity(null))}
              {!peopleTab &&
                !term &&
                !activity &&
                includeOutings &&
                action('Create an outing', () =>
                  navigation.navigate('CreateOuting'),
                )}
            </View>
          ) : null
        }
        ListFooterComponent={
          <View style={{ paddingHorizontal: 20 }}>
            {loading && (
              <LoadingPlaceholder variant="list" label="Loading search results" />
            )}
            {error && (
              <>
                <Sans size={13} color={t.textSub}>
                  {remote.error
                    ? 'Could not load outings.'
                    : people.peopleError}
                </Sans>
                {action('Retry search', retry)}
              </>
            )}
            {remote.more && action('More outings', remote.next)}
          </View>
        }
      />
      {picking && (
        <ActivityBubblePicker
          modal
          visible
          single
          title="Choose an activity"
          selected={activity ? [activity] : []}
          onClose={() => setPicking(false)}
          onToggle={selectActivity}
        />
      )}
    </View>
  );
}
