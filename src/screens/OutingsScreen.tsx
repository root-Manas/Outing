import { useActivityCatalog } from '../services/activityService';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { AppState, View, FlatList, Pressable, RefreshControl } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { DAY_NAMES, MONTH_NAMES, MONTH_SHORT, addDays, fmt } from '../data/catalog';
import { NeoCard } from '../components/NeoCard';
import { outingAccess } from '../services/outingAccess';
import { Header } from '../components/Header';
import { FeedGlyph } from '../components/FeedGlyph';
import { Syne, Sans } from '../components/Wordmark';
import { useAppStore } from '../store/appStore';

import { joinOuting, useOutingInvitations } from '../services/outingAttendance';
import { outingScheduleWindow } from '../services/outingSchedule';
import { shareContent } from '../services/shareContent';
import { useRecommendationPreferences } from '../services/recommendationPreferences';
import { useApproximateCity } from '../services/useApproximateCity';
import { useInterestOutings } from '../services/useInterestOutings';
import { preferredOutingTimes, rankOutings } from '../services/rankOutings';
import { canBrowseOuting, outingDistanceMeters } from '../services/outingDiscovery';
import { useOutingClock } from '../services/useOutingClock';
import { useDayOutings } from '../services/useDayOutings';
import { PlaceLink } from '../components/PlaceLink';

export function OutingsScreen({ navigation }: any) {
  const { t } = useTheme();
  const now = useOutingClock();
  const owner = useAppStore(s => s.session?.user?.id);
  const signedIn = !!owner;
  const invitations = useOutingInvitations();
  const today = new Date(now);
  const todayKey = fmt(today);
  const days = useMemo(() => {
    const firstDay = new Date(todayKey + 'T00:00');
    const { max } = outingScheduleWindow(firstDay);
    const result: Date[] = [];
    for (let day = firstDay; day <= max; day = addDays(day, 1)) result.push(day);
    return result;
  }, [todayKey]);
  const [viewMode, setViewMode] = useState<'all' | 'for_you' | 'by_date'>('all');
  const [chosenDate, setSelDate] = useState(todayKey);
  const selDate = chosenDate < todayKey ? todayKey : chosenDate;
  const dateRail = React.useRef<FlatList<Date>>(null);
  const selectedDay = new Date(selDate + 'T00:00');
  const lastDay = days[days.length - 1];
  const jumpToMonth = (delta: number) => {
    const first = new Date(selectedDay.getFullYear(), selectedDay.getMonth() + delta, 1);
    const index = Math.max(0, days.findIndex(day => day >= first));
    setSelDate(fmt(days[index]));
    setViewMode('by_date');
    dateRail.current?.scrollToIndex({ index, animated: false });
  };

  const byDate = viewMode === 'by_date' && signedIn;
  const dayPage = useDayOutings(owner, selDate, byDate);
  const loadDay = dayPage.load;
  const currentUserId = useAppStore((s) => s.currentUserId);
  const outings = useAppStore((s) => s.outings);
  const activityCatalog = useActivityCatalog((byDate ? dayPage.cards ?? [] : outings).map(item => item.activity));
  const outingParticipants = useAppStore((s) => s.outingParticipants);
  const rsvpOuting = useAppStore((s) => s.rsvpOuting);
  const acceptInvitation = useAppStore((s) => s.acceptInvitation);
  const follows = useAppStore((s) => s.follows);
  const groups = useAppStore((s) => s.groups);
  const groupMembers = useAppStore((s) => s.groupMembers);
  const syncBackendData = useAppStore((s) => s.syncBackendData);

  const profile = useAppStore(s => s.profile);
  const cursor = useAppStore(s => s.discoveryCursor);
  const loadingPage = useAppStore(s => s.discoveryLoading);
  const pageError = useAppStore(s => s.discoveryError);
  const loadPage = useAppStore(s => s.loadDiscoveryPage);
  const listCursor = byDate ? dayPage.cursor : cursor;
  const listError = byDate ? dayPage.error : pageError;
  const listLoading = byDate ? dayPage.loading : loadingPage;
  const loadList = byDate ? dayPage.load : loadPage;
  useFocusEffect(useCallback(() => {
    const refreshStaleArea = () => {
      const state = useAppStore.getState();
      if (owner && !state.discoveryLoading && state.discoveryUpdatedAt && Date.now() - state.discoveryUpdatedAt > 120_000) {
        void state.loadDiscoveryPage();
      }
    };
    if (!byDate) refreshStaleArea();
    const sub = AppState.addEventListener('change', next => {
      if (next !== 'active') return;
      if (byDate) void loadDay();
      else refreshStaleArea();
    });
    return () => sub.remove();
  }, [owner, byDate, loadDay]));
  const personal = viewMode === 'for_you';
  const preferences = useRecommendationPreferences(owner);
  const cityFallback = useApproximateCity(owner, preferences.enabled && !profile.city?.trim()
    && !(Number.isFinite(profile.latitude) && Number.isFinite(profile.longitude)));
  const [refreshVersion, setRefreshVersion] = useState(0);
  const extra = useInterestOutings(owner, profile.activities, preferences.weights, personal, refreshVersion);
  const extraById = useMemo(() => new Map(extra.map(card => [card.id, card])), [extra]);
  const candidates = useMemo(() => {
    if (!personal || !extra.length) return outings;
    const byId = new Map(outings.map(o => [o.id, o]));
    for (const card of extra) if (card.visibility === 'public' && !byId.has(card.id)) byId.set(card.id, card);
    return Array.from(byId.values());
  }, [outings, extra, personal]);
  const upcoming = useMemo(() => candidates.filter(o => new Date(o.date + 'T' + o.time).getTime() >= now
    && canBrowseOuting(o, currentUserId, outingParticipants[o.id]?.[currentUserId] ?? extraById.get(o.id)?.viewerStatus, owner, invitations.has(o.id))),
    [candidates, now, invitations, currentUserId, outingParticipants, owner, extraById]);
  const distances = useMemo(() => {
    const result = new Map<number, number>();
    for (const outing of upcoming) {
      const distance = outingDistanceMeters(profile.latitude, profile.longitude, outing);
      if (distance !== undefined) result.set(outing.id, distance);
    }
    return result;
  }, [upcoming, profile.latitude, profile.longitude]);

  const [joiningId, setJoiningId] = useState<number | null>(null);
  const joiningLock = React.useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshVersion(n => n + 1);
    try {
      if (byDate) await loadDay();
      else await syncBackendData({ force: true });
    } finally {
      setRefreshing(false);
    }
  }, [byDate, loadDay, syncBackendData]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const visibleOutings = useMemo(() => {
    if (byDate) return (dayPage.cards ?? []).filter(card => Date.parse(card.startsAt) >= now);
    if (viewMode === 'by_date') return upcoming.filter(o => o.date === selDate).sort((a,b) => a.time.localeCompare(b.time));
    const joined = groups.filter(g => (groupMembers[g.id] || []).includes(currentUserId));
    return rankOutings(upcoming, personal, {
      now, city: profile.city || cityFallback || '', radius: profile.radius || 10, distances,
      interests: new Set([...profile.activities, ...joined.map(g => g.activity)]),
      preferredTimes: preferredOutingTimes(personal && preferences.enabled ? outings.filter(o => {
        const status = outingParticipants[o.id]?.[currentUserId];
        return status === 'confirmed' || status === 'attended';
      }) : []),
      groupIds: new Set(joined.map(g => g.id)), follows: new Set(follows), invitations, weights: preferences.weights,
    });
  }, [byDate, dayPage.cards, now, viewMode, upcoming, selDate, groups, groupMembers, currentUserId,
    personal, profile, cityFallback, distances, follows, invitations, preferences.weights, preferences.enabled, outings, outingParticipants]);

  const dayAttendance = useMemo(() => new Map(dayPage.cards?.map(card => [card.id, card.viewerStatus])), [dayPage.cards]);
  const knownDates = useMemo(() => new Set(upcoming.map(outing => outing.date)), [upcoming]);

  const fmtFullDate = (d: string) => {
    const dt = new Date(`${d}T00:00`);
    return `${DAY_NAMES[dt.getDay()]}, ${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
  };

  async function join(outingId: number, invited: boolean) {
    if (joiningLock.current) return;
    joiningLock.current = true;
    setJoiningId(outingId);
    try {
      const result = signedIn ? await joinOuting(outingId)
        : invited ? acceptInvitation(outingId, currentUserId) : rsvpOuting(outingId, currentUserId);
      setNotice({
        confirmed: 'You’re going.', pending: 'Request sent to the host.',
        full: 'This outing is full.', blocked: 'This outing is no longer available.',
        already: 'You’re already registered.',
      }[result]);
    } catch {
      setNotice('Couldn’t save your RSVP. Try again.');
    } finally {
      joiningLock.current = false;
      setJoiningId(null);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark right={
        <>
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('MyOutings')} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: sp.sm }}>
          <Sans size={13} weight="700" color={t.text}>My outings</Sans>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Create outing" onPress={() => navigation.navigate('CreateOuting')}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.invBg, alignItems: 'center', justifyContent: 'center' }}>
            <FeedGlyph name="add" color={t.inv} size={20} />
          </View>
        </Pressable>
        </>
      } />
      <View style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.md }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: t.surface, borderWidth: 1, borderColor: t.borderHi, borderRadius: 12, overflow: 'hidden' }}>
            {(['all', 'for_you', 'by_date'] as const).map(mode => {
              const active = viewMode === mode;
              return <Pressable key={mode} accessibilityRole="tab" accessibilityState={{ selected: active }}
                onPress={() => setViewMode(mode)}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderLeftWidth: mode === 'all' ? 0 : 1, borderColor: t.borderHi, backgroundColor: active ? t.text : t.surface }}>
                <Sans size={13} weight="700" color={active ? t.bg : t.textSub}>
                  {mode === 'all' ? 'All' : mode === 'for_you' ? 'For you' : 'By date'}
                </Sans>
              </Pressable>;
            })}
          </View>
        </View>
            {/* Date strip */}
            <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.sm, flexDirection: 'row', alignItems: 'center' }}>
              <Syne size={19} style={{ flex: 1, color: t.text }}>
                {MONTH_NAMES[Number(selDate.slice(5, 7)) - 1]} {selDate.slice(0, 4)}
              </Syne>
              {([-1, 1] as const).map(delta => {
                const edge = delta < 0 ? days[0] : lastDay;
                const disabled = edge.getMonth() === selectedDay.getMonth() && edge.getFullYear() === selectedDay.getFullYear();
                return <Pressable key={delta} accessibilityRole="button" accessibilityLabel={delta < 0 ? 'Previous month' : 'Next month'}
                  disabled={disabled} accessibilityState={{ disabled }} onPress={() => jumpToMonth(delta)}
                  style={{ height: 48, width: 48, justifyContent: 'center', alignItems: 'center', opacity: disabled ? 0.3 : 1 }}>
                  <View style={{ width: 9, height: 9, borderTopWidth: 2, borderRightWidth: 2, borderColor: t.text, transform: [{ rotate: delta < 0 ? '-135deg' : '45deg' }] }} />
                </Pressable>;
              })}
            </View>

            <View style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.border }}>
              <FlatList ref={dateRail} horizontal data={days} keyExtractor={fmt}
                initialScrollIndex={Math.max(0, days.findIndex(d => fmt(d) === selDate))}
                initialNumToRender={8} windowSize={5}
                getItemLayout={(_data, index) => ({ length: 62, offset: index * 62, index })}
                showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
                renderItem={({ item: d }) => {
                  const key = fmt(d);
                  const active = viewMode === 'by_date' && key === selDate;
                  const hasOutings = active && byDate && dayPage.cards ? visibleOutings.length > 0 : knownDates.has(key);
                  return (
                    <Pressable
                      key={key} accessibilityRole="button" accessibilityLabel={fmtFullDate(key) + (hasOutings ? ', outings available' : '')} accessibilityState={{ selected: active }}
                      onPress={() => { setSelDate(key); setViewMode('by_date'); }}
                      style={{
                        width: 62,
                        paddingTop: 13,
                        paddingBottom: 11,
                        backgroundColor: active ? t.text : t.bg,
                        borderRightWidth: 1, borderRightColor: t.border,
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Sans size={11} weight="700" color={active ? t.bg : t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        {key === todayKey ? 'Today' : DAY_NAMES[d.getDay()]}
                      </Sans>
                      <Syne size={22} style={{ color: active ? t.bg : t.textSub }}>{d.getDate()}</Syne>
                      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: hasOutings ? active ? t.bg : t.accent : 'transparent' }} />
                    </Pressable>
                  );
                }} />
            </View>

        <FlatList
          data={visibleOutings}
          keyExtractor={item => String(item.id)}
          initialNumToRender={4}
          maxToRenderPerBatch={5}
          windowSize={5}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
          contentContainerStyle={{ padding: sp.lg }}
          ListFooterComponent={signedIn && (listCursor || listError || listLoading) ? (
            <Pressable accessibilityRole="button" disabled={listLoading} onPress={() => void loadList(!!listCursor)}
              style={{ alignItems: 'center', padding: 14 }}>
              <Sans size={13} weight="600" color={t.textSub}>{listLoading ? 'Loading outings…' : listError ? 'Retry loading outings' : 'Show more outings'}</Sans>
            </Pressable>
          ) : null}
          ListEmptyComponent={!listLoading && !listError ? (
            <NeoCard style={{ flexDirection: 'row', borderRadius: 14, overflow: 'hidden', borderWidth: 1, elevation: 0, shadowOpacity: 0 }}>
              <View style={{ width: 82, backgroundColor: t.surfaceHigh, borderRightWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center', paddingVertical: sp.md }}>
                <Sans size={12} weight="700" color={t.textSub} style={{ textTransform: 'uppercase' }}>{MONTH_SHORT[(viewMode === 'by_date' ? selectedDay : today).getMonth()]}</Sans>
                <Syne size={32} style={{ color: t.text }}>{(viewMode === 'by_date' ? selectedDay : today).getDate()}</Syne>
                <View style={{ width: 24, height: 2, backgroundColor: t.accent, marginTop: sp.sm }} />
              </View>
              <View style={{ flex: 1, alignItems: 'flex-start', gap: sp.md, padding: sp.lg }}>
                <Syne size={21} style={{ color: t.text }}>
                  {viewMode === 'by_date' ? 'No outings on this date' : viewMode === 'for_you' ? 'No matches for you yet' : 'No upcoming outings here yet'}
                </Syne>
                <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CreateOuting')}
                  style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: sp.md, backgroundColor: t.invBg, borderRadius: 10 }}>
                  <Sans size={14} weight="700" color={t.inv}>Create an outing</Sans>
                </Pressable>
              </View>
            </NeoCard>
          ) : null}
          renderItem={({ item: outing }) => {
            const activity = activityCatalog.find(item => item.id === outing.activity);
            const date = new Date(outing.date + 'T' + outing.time);
            const access = outingAccess(outing, {
              userId: currentUserId, uid: owner, status: byDate ? dayAttendance.get(outing.id) : outingParticipants[outing.id]?.[currentUserId] ?? extraById.get(outing.id)?.viewerStatus,
              invited: (!byDate && invitations.has(outing.id)) || outing.invitedUserIds.includes(currentUserId), now,
            });
            const openDetails = () => byDate || (personal && extraById.has(outing.id)) ? navigation.navigate('SharedItem', { kind: 'outing', id: outing.id }) : navigation.navigate('OutingDetails', { outingId: outing.id });
            const spots = Math.max(0, outing.max - outing.attendees);
            const distance = distances.get(outing.id);
            const busy = joiningId === outing.id;
            const disabled = access.canJoin && joiningId !== null;
            return (
              <NeoCard style={{ marginBottom: sp.md, borderRadius: 14, borderWidth: 1, elevation: 0, shadowOpacity: 0, overflow: 'hidden' }}>
                <View style={{ flexDirection: 'row' }}>
                  <View style={{ width: 82, padding: sp.sm, paddingVertical: sp.md, alignItems: 'center', backgroundColor: t.surfaceHigh, borderRightWidth: 1, borderColor: t.border }}>
                    <Sans size={12} weight="700" color={t.textSub} style={{ textTransform: 'uppercase' }}>{MONTH_SHORT[date.getMonth()]}</Sans>
                    <Syne size={32} style={{ color: t.text }}>{date.getDate()}</Syne>
                    <View style={{ width: 24, height: 2, backgroundColor: t.accent, marginVertical: sp.sm }} />
                    <Sans size={13} weight="600" color={t.textSub} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Sans>
                  </View>
                  <View style={{ flex: 1, padding: sp.md, gap: sp.sm }}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`View ${outing.title}`} onPress={openDetails}
                      style={{ gap: sp.xs, minHeight: 48, justifyContent: 'center' }}>
                      <Syne size={20} numberOfLines={2} style={{ color: t.text }}>{outing.title}</Syne>
                      {!!activity && <Sans size={13} weight="600" color={t.textSub}>{activity.emoji} {activity.label}</Sans>}
                      {!!outing.host && <Sans size={12} color={t.textMute}>Hosted by {outing.host}</Sans>}
                    </Pressable>
                    <PlaceLink value={outing.location} size={14} color={t.text} />
                    {viewMode === 'for_you' && distance !== undefined && <Sans size={12} color={t.textMute}>{(distance / 1000).toFixed(1)} km away</Sans>}
                  </View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: sp.sm, paddingHorizontal: sp.md, paddingVertical: sp.sm, borderTopWidth: 1, borderTopColor: t.border }}>
                  <View style={{ flexGrow: 1, gap: 2 }}>
                    <Sans size={13} weight="600" color={t.text}>{spots === 0 ? 'Full' : spots === 1 ? '1 spot left' : `${spots} spots left`}</Sans>
                    <Sans size={12} color={t.textSub}>{outing.attendees} going</Sans>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Share outing: ${outing.title}`}
                    onPress={() => { void shareContent('outing', outing.id, outing.title); }}
                    style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 }}>
                    <Sans size={13} weight="600" color={t.textSub}>Share</Sans>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy }}
                    disabled={disabled} onPress={access.canJoin ? () => void join(outing.id, access.kind === 'invited') : openDetails}
                    style={{ minHeight: 48, justifyContent: 'center', borderRadius: 10, paddingHorizontal: 14, backgroundColor: access.canJoin ? t.invBg : t.surfaceHigh, opacity: disabled ? 0.6 : 1 }}>
                    <Sans size={13} weight="700" color={access.canJoin ? t.inv : t.text}>{busy ? 'Saving…' : access.label}</Sans>
                  </Pressable>
                </View>
              </NeoCard>
            );
          }}
        />
      </View>

      {notice ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ borderRadius: 12, position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}

    </View>
  );
}
