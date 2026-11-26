import { useActivityCatalog } from '../services/activityService';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { AppState, View, FlatList, Pressable, Text, Modal, RefreshControl } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { DAY_NAMES, MONTH_NAMES, MONTH_SHORT, addDays, fmt } from '../data/catalog';
import { NeoCard } from '../components/NeoCard';
import { NeoBtn } from '../components/NeoBtn';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { useAppStore } from '../store/appStore';

import { joinOuting, useOutingInvitations } from '../services/outingAttendance';
import { outingScheduleWindow } from '../services/outingSchedule';
import { canBrowseOuting, outingLocationScore, outingDistanceMeters } from '../services/outingDiscovery';
import { useOutingClock } from '../services/useOutingClock';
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
  const [selDate, setSelDate] = useState(fmt(today));

  const currentUserId = useAppStore((s) => s.currentUserId);
  const outings = useAppStore((s) => s.outings);
  const activityCatalog = useActivityCatalog(outings.map(item => item.activity));
  const outingParticipants = useAppStore((s) => s.outingParticipants);
  const getOutingStatus = useAppStore((s) => s.getOutingStatus);
  const isUserInvited = useAppStore((s) => s.isUserInvited);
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
  useFocusEffect(useCallback(() => {
    const refreshStaleArea = () => {
      const state = useAppStore.getState();
      if (owner && !state.discoveryLoading && state.discoveryUpdatedAt && Date.now() - state.discoveryUpdatedAt > 120_000) {
        void state.loadDiscoveryPage();
      }
    };
    refreshStaleArea();
    const sub = AppState.addEventListener('change', next => { if (next === 'active') refreshStaleArea(); });
    return () => sub.remove();
  }, [owner]));
  const upcoming = useMemo(() => outings.filter(o => new Date(o.date + 'T' + o.time).getTime() >= now
    && (invitations.has(o.id) || canBrowseOuting(o, currentUserId, outingParticipants[o.id]?.[currentUserId]))),
    [outings, now, invitations, currentUserId, outingParticipants]);
  const distances = useMemo(() => {
    const result = new Map<number, number>();
    for (const outing of upcoming) {
      const distance = outingDistanceMeters(profile.latitude, profile.longitude, outing);
      if (distance !== undefined) result.set(outing.id, distance);
    }
    return result;
  }, [upcoming, profile.latitude, profile.longitude]);

  const [consentVisible, setConsentVisible] = useState(false);
  const [pendingOutingId, setPendingOutingId] = useState<number | null>(null);
  const [joiningId, setJoiningId] = useState<number | null>(null);
  const joiningLock = React.useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncBackendData({ force: true });
    } finally {
      setRefreshing(false);
    }
  }, [syncBackendData]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  // Algo: score each outing for "For You" relevance
  const scoreOuting = useMemo(() => {
    // Activities the user engages with (from their groups)
    const userGroupIds = groups.filter((g) => (groupMembers[g.id] || []).includes(currentUserId)).map((g) => g.id);
    const preferredActivities = new Set([...profile.activities, ...groups.filter((g) => userGroupIds.includes(g.id)).map((g) => g.activity)]);
    // People in the user's social graph
    const followSet = new Set(follows);

    return (o: typeof outings[0]) => {
      let score = outingLocationScore(profile.city, o.location, distances.get(o.id), profile.radius);
      // +30 if the activity matches user's group interests
      if (preferredActivities.has(o.activity)) score += 30;
      // +25 if hosted by someone the user follows
      if (followSet.has(o.createdBy)) score += 25;
      // +15 if any invited user is someone the user follows
      if (o.invitedUserIds?.some((id) => followSet.has(id))) score += 15;
      // +20 if the outing's group overlaps with user's groups
      if (userGroupIds.includes(o.groupId)) score += 20;
      // +10 for high availability (more spots left = more relevant)
      if (o.max - o.attendees > 5) score += 10;
      // Time proximity bonus: closer outings score higher (max +20)
      const daysAway = Math.max(0, (new Date(`${o.date}T${o.time}`).getTime() - now) / 86400000);
      if (daysAway <= 7) score += 20;
      else if (daysAway <= 14) score += 10;
      return score;
    };
  }, [currentUserId, follows, groupMembers, groups, profile, distances, now]);

  const visibleOutings = useMemo(() => {
    const scoped = upcoming.slice();
    if (viewMode === 'all') {
      return scoped.sort((a, b) => `${a.date}-${a.time}`.localeCompare(`${b.date}-${b.time}`));
    }
    if (viewMode === 'for_you') {
      return scoped
        .map((o) => ({ ...o, _score: scoreOuting(o) }))
        .sort((a, b) => b._score - a._score || a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id - b.id);
    }
    return scoped
      .filter((outing) => outing.date === selDate)
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [upcoming, scoreOuting, selDate, viewMode]);

  const upcomingDates = useMemo(() => new Set(upcoming.map(o => o.date)), [upcoming]);

  const fmtFullDate = (d: string) => {
    const dt = new Date(`${d}T00:00`);
    return `${DAY_NAMES[dt.getDay()]}, ${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
  };

  const openConsent = (outingId: number) => {
    setPendingOutingId(outingId);
    setConsentVisible(true);
  };

  const confirmAction = async () => {
    if (!pendingOutingId || joiningLock.current) return;
    joiningLock.current = true;
    setJoiningId(pendingOutingId);
    const invited = isUserInvited(pendingOutingId, currentUserId);
    setConsentVisible(false);
    let result;
    try {
      result = signedIn ? await joinOuting(pendingOutingId) : invited ? acceptInvitation(pendingOutingId, currentUserId) : rsvpOuting(pendingOutingId, currentUserId);
    } catch {
      setNotice('Could not save your RSVP. Please try again.');
      return;
    } finally { joiningLock.current = false; setJoiningId(null); }
    setPendingOutingId(null);

    if (result === 'confirmed') setNotice('Your place is confirmed. You are in!');
    if (result === 'pending') setNotice('Request sent. Waiting for host approval.');
    if (result === 'full') setNotice('This outing is currently full.');
    if (result === 'blocked') setNotice('This outing is no longer available to join.');
    if (result === 'already') setNotice('You are already registered.');
  };

  const getCtaLabel = (outingId: number) => {
    const status = getOutingStatus(outingId, currentUserId);
    if (status === 'confirmed') return '✓ Joined';
    if (status === 'pending') return '⌚ Requested';
    const outing = outings.find((item) => item.id === outingId);
    if (outing && outing.attendees >= outing.max) return 'Full';
    if (!outing || invitations.has(outing.id)) return 'Join';
    return outing.joinMode === 'host_review' ? 'Request to Join' : 'Join';
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark />
      <View style={{ flex: 1 }}>
        {viewMode === 'by_date' && (
          <>
            {/* Date strip */}
            <View style={{ paddingHorizontal: sp.lg, paddingTop: 14, paddingBottom: sp.sm, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Sans size={11} color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 1.1 }}>
                {MONTH_NAMES[Number(selDate.slice(5, 7)) - 1]} {selDate.slice(0, 4)}
              </Sans>
            </View>

            <View style={{ flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: t.border }}>
              <FlatList horizontal data={days} keyExtractor={fmt}
                initialNumToRender={8} windowSize={5}
                getItemLayout={(_data, index) => ({ length: 62, offset: index * 62, index })}
                showsHorizontalScrollIndicator={false} style={{ flex: 1, maxHeight: 80 }}
                renderItem={({ item: d }) => {
                  const key = fmt(d);
                  const active = key === selDate;
                  const hasOutings = upcomingDates.has(key);
                  return (
                    <Pressable
                      key={key}
                      onPress={() => { setSelDate(key); setViewMode('by_date'); }}
                      style={{
                        width: 62,
                        paddingTop: 13,
                        paddingBottom: 11,
                        backgroundColor: active ? t.text : t.bg,
                        borderRightWidth: 1,
                        borderRightColor: t.border,
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Sans size={9} weight="700" color={active ? t.bg : t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 1.1 }}>
                        {DAY_NAMES[d.getDay()]}
                      </Sans>
                      <Syne size={22} style={{ color: active ? t.bg : t.textSub }}>{d.getDate()}</Syne>
                      <View style={{ width: 5, height: 5, backgroundColor: hasOutings ? (active ? t.bg : t.text) : 'transparent' }} />
                    </Pressable>
                  );
                }} />
            </View>
          </>
        )}

        <View style={{ paddingHorizontal: sp.lg, paddingTop: 14, paddingBottom: sp.xs }}>
          <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: t.border, marginBottom: 10 }}>
            {(['all', 'for_you', 'by_date'] as const).map((mode, i) => {
              const label = mode === 'all' ? 'All' : mode === 'for_you' ? 'For You' : 'By Date';
              const active = viewMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => setViewMode(mode)}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 8, backgroundColor: active ? t.text : t.surface, borderRightWidth: i < 2 ? 1 : 0, borderRightColor: t.border }}
                >
                  <Sans size={11} weight="700" color={active ? t.bg : t.textSub}>{label}</Sans>
                </Pressable>
              );
            })}
          </View>
          <Syne size={12} style={{ color: t.textMute, letterSpacing: 0.6, textTransform: 'uppercase' }}>
            {viewMode === 'all' ? 'All Upcoming Outings' : viewMode === 'for_you' ? 'Your Outings' : fmtFullDate(selDate)}
          </Syne>
        </View>

        <FlatList
          data={visibleOutings}
          keyExtractor={item => String(item.id)}
          initialNumToRender={4}
          maxToRenderPerBatch={5}
          windowSize={5}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
          contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}
          ListFooterComponent={signedIn && (cursor || pageError || loadingPage) ? (
            <Pressable accessibilityRole="button" disabled={loadingPage} onPress={() => void loadPage(!!cursor)}
              style={{ alignItems: 'center', padding: 14 }}>
              <Sans size={13} weight="600" color={t.textSub}>{loadingPage ? 'Loading outings…' : pageError ? 'Retry loading outings' : 'Show more outings'}</Sans>
            </Pressable>
          ) : null}
          ListEmptyComponent={(
            <NeoCard style={{ padding: 36, alignItems: 'center' }}>
              <Syne size={15} style={{ color: t.textDim, marginBottom: 6 }}>
                {viewMode === 'all' ? 'No outings available right now.' : viewMode === 'for_you' ? 'No outings for you yet.' : 'No outings listed for this date.'}
              </Syne>
              <Sans size={13} color={t.textDim}>
                {viewMode === 'by_date' ? 'Try another date or create a new outing.' : 'Check back shortly or create a new outing.'}
              </Sans>
            </NeoCard>
          )}
          renderItem={({ item: outing }) => {
              const act = activityCatalog.find((activity) => activity.id === outing.activity);
              const hr = parseInt(outing.time.split(':')[0], 10);
              const mn = outing.time.split(':')[1];
              const ampm = hr >= 12 ? 'PM' : 'AM';
              const hr12 = hr > 12 ? hr - 12 : hr === 0 ? 12 : hr;
              
              const d = new Date(`${outing.date}T${outing.time}`);
              const mth = MONTH_SHORT[d.getMonth()];
              const dt = d.getDate();

              const ctaLabel = getCtaLabel(outing.id);
              const disabled = joiningId !== null || ctaLabel === 'Full' || ctaLabel === '✓ Joined' || ctaLabel === '⌚ Requested';

              
              const hostName = outing.host || 'Host';
              
              // Avatar cluster processing — use confirmed participants
              const participantMap = outingParticipants[outing.id] || {};
              const confirmedIds = Object.entries(participantMap)
                .filter(([, status]) => status === 'confirmed')
                .map(([id]) => Number(id));
              const avatarCount = Math.min(confirmedIds.length, 3);

              return (
                  <NeoCard style={{ marginBottom: sp.md, padding: 0, borderRadius: 16, overflow: 'hidden', borderWidth: 1, elevation: 0, shadowOpacity: 0 }}>
                    <View style={{ flexDirection: 'row' }}>
                      {/* Left Sidebar: Calendar Tear-off Badge */}
                      <View style={{ width: 65, borderRightWidth: 1, borderRightColor: t.border, backgroundColor: t.surface, alignItems: 'center', paddingTop: sp.md, paddingBottom: sp.md }}>
                        <Sans size={11} weight="700" color={t.accent} style={{ textTransform: 'uppercase', marginBottom: 2 }}>{mth}</Sans>
                        <Syne size={24} style={{ color: t.text }}>{dt}</Syne>
                        <View style={{ height: 1, width: 24, backgroundColor: t.border, marginVertical: 8 }} />
                        <Sans size={13} weight="600" color={t.textMute}>{String(hr12).padStart(2, '0')}</Sans>
                        <Sans size={10} color={t.textDim}>{mn} {ampm}</Sans>
                      </View>

                      {/* Main Card Content */}
                      <View style={{ flex: 1 }}>
                        <View style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                <Pressable style={{ flexShrink: 1 }} accessibilityRole="button" accessibilityLabel={outing.title} onPress={() => navigation.navigate('OutingDetails', { outingId: outing.id })}>
                                  <Syne size={17} style={{ color: t.text }} numberOfLines={2}>{outing.title}</Syne>
                                </Pressable>
                                {outing.visibility === 'private' && (
                                  <View style={{ backgroundColor: t.text, paddingHorizontal: 6, paddingVertical: 1, borderWidth: 1, borderColor: t.text }}>
                                    <Sans size={8} weight="700" color={t.bg}>PVT</Sans>
                                  </View>
                                )}
                              </View>
                              <Sans size={12} color={t.textMute} numberOfLines={1}>
                                Hosted by {hostName}
                              </Sans>
                            </View>
                            <Text style={{ fontSize: 22 }}>{act?.emoji}</Text>
                          </View>
                        </View>

                        <View style={{ paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', alignItems: 'center' }}>
                          <View style={{ flex: 1 }}>
                            <Sans size={10} color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>Location</Sans>
                            <PlaceLink value={outing.location} size={13} color={t.text} />
                            {viewMode === 'for_you' && distances.has(outing.id) && <Sans size={12} color={t.textMute}>{(distances.get(outing.id)! / 1000).toFixed(1)} km away</Sans>}
                          </View>
                        </View>

                        <View style={{ paddingHorizontal: sp.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          {/* Attendee Avatar Cluster */}
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            {avatarCount > 0 ? (
                              <>
                                <View style={{ flexDirection: 'row', marginRight: 8 }}>
                                  {confirmedIds.slice(0, 3).map((id, i) => (
                                    <View key={id} style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.bg, marginLeft: i > 0 ? -8 : 0, alignItems: 'center', justifyContent: 'center', zIndex: 10 - i }}>
                                      <Sans size={9} weight="700" color={t.text}>{'👤'}</Sans>
                                    </View>
                                  ))}
                                </View>
                                <Sans size={12} color={t.textMute}>
                                  {outing.attendees > 3 ? `+${outing.attendees - 3} going` : `${outing.attendees} going`}
                                </Sans>
                              </>
                            ) : (
                              <Sans size={12} color={t.textMute}>{outing.attendees > 0 ? `${outing.attendees} going` : 'Be the first to join'}</Sans>
                            )}
                          </View>
                          <Sans size={12} weight="600" color={outing.attendees >= outing.max ? t.danger : t.textSub}>
                            {Math.max(0, outing.max - outing.attendees)} spots left
                          </Sans>
                        </View>

                        <View style={{ flexDirection: 'row', gap: sp.sm, padding: sp.md, backgroundColor: t.surfaceHigh }}>
                          <NeoBtn
                            full
                            small
                            onPress={() => navigation.navigate('OutingDetails', { outingId: outing.id })}
                            style={{ flex: 1, borderRadius: 12, elevation: 0, shadowOpacity: 0 }}
                          >
                            Details
                          </NeoBtn>
                          <NeoBtn
                            full
                            small
                            invert={disabled}
                            disabled={disabled}
                            onPress={() => openConsent(outing.id)}
                            style={{ flex: 1.5, borderRadius: 12, elevation: 0, shadowOpacity: 0 }}
                          >
                            {joiningId === outing.id ? 'Saving…' : ctaLabel}
                          </NeoBtn>
                        </View>
                      </View>
                    </View>
                  </NeoCard>
              );
            }}
        />
      </View>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}

      <Modal visible={consentVisible} transparent animationType="fade" onRequestClose={() => setConsentVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderRadius: 18, padding: sp.lg, gap: 12 }}>
            <Syne size={20} style={{ color: t.text }}>{pendingOutingId && getCtaLabel(pendingOutingId) === 'Join' ? 'Join this outing?' : 'Send a join request?'}</Syne>
            <Sans size={14} color={t.textSub}>{outings.find(o => o.id === pendingOutingId)?.title}</Sans>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: sp.md }}>
              <Pressable accessibilityRole="button" onPress={() => setConsentVisible(false)} style={{ padding: 12 }}><Sans color={t.text}>Cancel</Sans></Pressable>
              <NeoBtn small invert onPress={confirmAction} style={{ borderRadius: 12 }}>{pendingOutingId && getCtaLabel(pendingOutingId) === 'Join' ? 'Join outing' : 'Send request'}</NeoBtn>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

