import { socialProofLabel, useOutingSocialProof, useProofViewport } from '../../features/outings/useOutingSocialProof.ts';
import { outingStart } from '../../features/outings/outingSchedule.ts';
import { LoadingPlaceholder } from '../../components/LoadingPlaceholder.tsx';
import { useActivityCatalog } from '../../features/activities/activityService.ts';
import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { AppState, Image, View, FlatList, Pressable, RefreshControl } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { sp } from '../../theme/tokens.ts';
import { DAY_NAMES, MONTH_SHORT } from '../../lib/catalog.ts';
import { NeoCard } from '../../components/NeoCard.tsx';
import { outingAccess } from '../../features/outings/outingAccess.ts';
import { Header } from '../../components/Header.tsx';
import { FeedGlyph } from '../../components/feed/FeedGlyph.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { useAppStore } from '../../store/appStore.ts';

import { useOutingInvitations, joinOrRsvpOuting } from '../../features/outings/outingAttendance.ts';
import { shareContent } from '../../features/people/shareContent.ts';
import { useRecommendationPreferences } from '../../features/outings/recommendationPreferences.ts';
import { useApproximateCity } from '../../features/outings/useApproximateCity.ts';
import { useInterestOutings } from '../../features/outings/useInterestOutings.ts';
import { preferredOutingTimes, rankOutings } from '../../features/outings/rankOutings.ts';
import { canBrowseOuting, formatOutingDistance, outingDistanceMeters } from '../../features/outings/outingDiscovery.ts';
import { useOutingClock } from '../../features/outings/useOutingClock.ts';
import { useHomeCoordinates } from '../../features/outings/useHomeCoordinates.ts';
import { useTransientNotice } from '../../hooks/useTransientNotice';
import { PlaceLink } from '../../components/PlaceLink.tsx';
import { MapPreviewCard } from '../../components/MapPreviewCard.tsx';
import { outingVenue, venueCoordinates } from '../../features/outings/outingVenue.ts';
import { isOutingFinished, outingEndMs } from '../../features/outings/outingCheckIn.ts';

export function OutingsScreen({ navigation }: any) {
  const { t } = useTheme();
  const now = useOutingClock();
  const owner = useAppStore(s => s.session?.user?.id);
  const signedIn = !!owner;
  const invitations = useOutingInvitations();
  const [viewMode, setViewMode] = useState<'all' | 'for_you'>('all');
  const currentUserId = useAppStore((s) => s.currentUserId);
  const outings = useAppStore((s) => s.outings);
  const outingParticipants = useAppStore((s) => s.outingParticipants);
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
    const sub = AppState.addEventListener('change', next => {
      if (next !== 'active') return;
      refreshStaleArea();
    });
    return () => sub.remove();
  }, [owner]));
  const personal = viewMode === 'for_you';
  const preferences = useRecommendationPreferences(owner);
  const cityFallback = useApproximateCity(owner, preferences.enabled && !profile.city?.trim()
    && !(Number.isFinite(profile.latitude) && Number.isFinite(profile.longitude)));
  const [refreshVersion, setRefreshVersion] = useState(0);
  const posts = useAppStore(s => s.posts);
  const extra = useInterestOutings(owner, profile.activities, preferences.weights, personal, refreshVersion);
  const extraById = useMemo(() => new Map(extra.map(card => [card.id, card])), [extra]);
  const candidates = useMemo(() => {
    if (!personal || !extra.length) return outings;
    const byId = new Map(outings.map(o => [o.id, o]));
    for (const card of extra) if (card.visibility === 'public' && !byId.has(card.id)) byId.set(card.id, card);
    return Array.from(byId.values());
  }, [outings, extra, personal]);
  const activityCatalog = useActivityCatalog(candidates.map(item => item.activity));
  const upcoming = useMemo(() => candidates.filter(o => outingEndMs(o) + 4 * 3600_000 >= now
    && canBrowseOuting(o, currentUserId, outingParticipants[o.id]?.[currentUserId] ?? extraById.get(o.id)?.viewerStatus, owner, invitations.has(o.id))),
    [candidates, now, invitations, currentUserId, outingParticipants, owner, extraById]);
  const deviceCoordinates = useHomeCoordinates();
  const { latitude, longitude } = deviceCoordinates ?? profile;
  const distances = useMemo(() => {
    const result = new Map<number, number>();
    for (const outing of upcoming) {
      const distance = outingDistanceMeters(latitude, longitude, outing);
      if (distance !== undefined) result.set(outing.id, distance);
    }
    return result;
  }, [upcoming, latitude, longitude]);

  const [joiningId, setJoiningId] = useState<number | null>(null);
  const joiningLock = React.useRef(false);
  const [notice, setNotice] = useTransientNotice(2600);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshVersion(n => n + 1);
    try {
      await syncBackendData({ force: true });
    } finally {
      setRefreshing(false);
    }
  }, [syncBackendData]);


  const rankContext = useMemo(() => {
    const joined = groups.filter(g => (groupMembers[g.id] || []).includes(currentUserId));
    return {
      now, city: profile.city || cityFallback || '', radius: profile.radius || 10, distances,
      interests: new Set([...profile.activities, ...joined.map(g => g.activity)]),
      preferredTimes: preferredOutingTimes(personal && preferences.enabled ? outings.filter(o => {
        const status = outingParticipants[o.id]?.[currentUserId];
        return status === 'confirmed' || status === 'attended';
      }) : []),
      groupIds: new Set(joined.map(g => g.id)), follows: new Set(follows), invitations, weights: preferences.weights,
    };
  }, [now, groups, groupMembers, currentUserId,
    personal, profile, cityFallback, distances, follows, invitations, preferences.weights, preferences.enabled, outings, outingParticipants]);

  const base = useMemo(() => rankOutings(upcoming, personal, rankContext), [upcoming, personal, rankContext]);
  const proofCandidates = useMemo(() => personal ? base.slice(0, 24).map(o => o.id) : [], [base, personal]);
  const viewport = useProofViewport(base.map(o => o.id));
  const counts = useOutingSocialProof(owner, [...proofCandidates, ...viewport.ids]);
  const visibleOutings = useMemo(() => {
    if (!personal || !counts.size) return base;
    const followedGoing = new Map(proofCandidates.map(id => [id, counts.get(id) || 0]));
    return rankOutings(upcoming, true, {...rankContext, followedGoing});
  }, [personal, counts, proofCandidates, base, upcoming, rankContext]);

  async function join(outingId: number, invited: boolean) {
    if (joiningLock.current) return;
    joiningLock.current = true;
    setJoiningId(outingId);
    setNotice(null);
    try {
      const result = await joinOrRsvpOuting(outingId, { uid: signedIn ? owner : undefined, userId: currentUserId, invited });
      if (result === 'full') setNotice('This outing is full.');
      if (result === 'blocked') setNotice('This outing is no longer available.');
    } catch {
      setNotice('Couldn’t save your RSVP. Try again.');
    } finally {
      joiningLock.current = false;
      setJoiningId(null);
    }
  }

  const recapOuting = useMemo(() => {
    if (!owner) return undefined;
    const myPostedOutingIds = new Set(
      posts
        .filter((p) => (p.authorUserId ? p.authorUserId === owner : p.user === 'You') && p.outingId && p.outingPhase === 'post')
        .map((p) => p.outingId!),
    );
    return outings.find((o) => {
      if (myPostedOutingIds.has(o.id)) return false;
      if (!isOutingFinished(o, now)) return false;
      const elapsed = now - outingStart(o).getTime();
      if (elapsed > 72 * 3600_000) return false;
      const isHost = o.hostUserId ? o.hostUserId === owner : o.createdBy === currentUserId;
      const myStatus = outingParticipants[o.id]?.[currentUserId];
      return isHost || myStatus === 'attended';
    });
  }, [outings, outingParticipants, posts, currentUserId, owner, now]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark />
      <View style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.md, paddingBottom: sp.sm, alignItems: 'flex-start' }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 12, padding: 4, gap: 4 }}>
            {(['all', 'for_you'] as const).map(mode => {
              const active = viewMode === mode;
              return (
                <Pressable key={mode} accessibilityRole="tab" accessibilityState={{ selected: active }}
                  onPress={() => setViewMode(mode)}
                  style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 8, backgroundColor: active ? t.invBg : 'transparent' }}>
                  <Sans size={12} weight="700" color={active ? t.inv : t.text}>
                    {mode === 'all' ? 'All' : 'For You'}
                  </Sans>
                </Pressable>
              );
            })}
          </View>
        </View>

        <FlatList
          data={visibleOutings}
          ListHeaderComponent={recapOuting ? (
            <View style={{ marginBottom: sp.md }}>
              <NeoCard
                onPress={() => navigation.navigate('FeedTab', { recapOutingId: recapOuting.id })}
                style={{ padding: sp.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: t.surfaceHigh }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 0.8 }}>POST-OUTING RECAP</Sans>
                  <Syne size={15} numberOfLines={1} style={{ color: t.text }}>How was {recapOuting.title}?</Syne>
                  <Sans size={12} color={t.textSub}>Share a moment for +20 XP</Sans>
                </View>
                <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 2, borderColor: t.borderHi, backgroundColor: t.surface }}>
                  <Sans size={12} weight="700" color={t.text}>Post →</Sans>
                </View>
              </NeoCard>
            </View>
          ) : null}
          onViewableItemsChanged={viewport.onViewableItemsChanged}
          keyExtractor={item => String(item.id)}
          initialNumToRender={4}
          maxToRenderPerBatch={5}
          windowSize={5}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: sp.lg, paddingBottom: 92 }}
          ListFooterComponent={signedIn && (cursor || pageError || loadingPage) ? (
            <Pressable accessibilityRole="button" disabled={loadingPage} onPress={() => void loadPage(!!cursor)}
              style={{ alignItems: 'center', padding: 14 }}>
              <Sans size={13} weight="600" color={t.textSub}>{loadingPage ? 'Loading outings…' : pageError ? 'Retry loading outings' : 'Show more outings'}</Sans>
            </Pressable>
          ) : null}
          ListEmptyComponent={loadingPage ? <LoadingPlaceholder label="Loading outings" /> : !pageError ? (
            <NeoCard style={{ flexDirection: 'row', overflow: 'hidden' }}>
              <View style={{ flex: 1, alignItems: 'flex-start', gap: sp.md, padding: sp.lg }}>
                <Syne size={21} style={{ color: t.text }}>
                  {viewMode === 'for_you' ? 'No matches for you yet' : 'No upcoming outings here yet'}
                </Syne>
                <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CreateOuting')}
                  style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: sp.md, backgroundColor: t.invBg, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 8 }}>
                  <Sans size={14} weight="700" color={t.inv}>Create an outing</Sans>
                </Pressable>
              </View>
            </NeoCard>
          ) : null}
          renderItem={({ item: outing }) => {
            const activity = activityCatalog.find(item => item.id === outing.activity);
            const date = outingStart(outing);
            const access = outingAccess(outing, {
              userId: currentUserId, uid: owner, status: outingParticipants[outing.id]?.[currentUserId] ?? extraById.get(outing.id)?.viewerStatus,
              invited: invitations.has(outing.id) || outing.invitedUserIds.includes(currentUserId), now,
            });
            const openDetails = () => personal && extraById.has(outing.id) ? navigation.navigate('SharedItem', { kind: 'outing', id: outing.id }) : navigation.navigate('OutingDetails', { outingId: outing.id });
            const spots = Math.max(0, outing.max - outing.attendees);
            const isFull = spots === 0;
            const distance = distances.get(outing.id);
            const busy = joiningId === outing.id;
            const disabled = access.canJoin && joiningId !== null;
            return (
              <NeoCard onPress={openDetails} style={{ marginBottom: sp.md, overflow: 'hidden', padding: 0 }}>
                {(() => {
                  const badges = (
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: t.invBg, borderWidth: 2, borderColor: t.borderHi }}>
                          <Sans size={11} weight="700" color={t.inv} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            {DAY_NAMES[date.getDay()]} {date.getDate()} {MONTH_SHORT[date.getMonth()]}
                          </Sans>
                        </View>
                        <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, backgroundColor: t.surface, borderWidth: 2, borderColor: t.borderHi }}>
                          <Sans size={11} weight="600" color={t.text} style={{ fontVariant: ['tabular-nums'] }}>
                            {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                          </Sans>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {outing.visibility === 'private' && (
                          <View style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: t.surface, borderWidth: 2, borderColor: t.borderHi }}>
                            <Sans size={10} weight="700" color={t.text}>PVT</Sans>
                          </View>
                        )}
                        {!!activity && (
                          <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, backgroundColor: t.surface, borderWidth: 2, borderColor: t.borderHi }}>
                            <Sans size={11} weight="700" color={t.text}>{activity.emoji} {activity.label}</Sans>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                  if (outing.coverUrl) {
                    return (
                      <View style={{ height: 156, backgroundColor: t.surfaceHigh, borderBottomWidth: 2, borderBottomColor: t.borderHi, position: 'relative' }}>
                        <Image source={{ uri: outing.coverUrl }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
                        <View style={{ position: 'absolute', top: 12, left: 12, right: 12 }}>
                          {badges}
                        </View>
                      </View>
                    );
                  }
                  return (
                    <View style={{ paddingHorizontal: sp.md, paddingTop: sp.md, paddingBottom: 4 }}>
                      {badges}
                    </View>
                  );
                })()}

                <View style={{ padding: sp.md, gap: sp.sm }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`View ${outing.title}`} onPress={openDetails}>
                    <Syne size={19} numberOfLines={2} style={{ color: t.text, marginBottom: 2 }}>{outing.title}</Syne>
                    {!!counts.get(outing.id) && <Sans size={12} color={t.textSub}>{socialProofLabel(counts.get(outing.id))}</Sans>}
                    {!!outing.host && <Sans size={13} color={t.textMute}>Hosted by <Sans size={13} weight="600" color={t.text}>{outing.host}</Sans></Sans>}
                  </Pressable>

                  {(() => {
                    const cardCoords = venueCoordinates(outing.location) ?? outing.venuePoint;
                    return (
                      <View style={{ borderRadius: 12, backgroundColor: t.surface, borderWidth: 2, borderColor: t.borderHi, overflow: 'hidden' }}>
                        {cardCoords ? (
                          <MapPreviewCard
                            embedded
                            latitude={cardCoords.latitude}
                            longitude={cardCoords.longitude}
                            label={outingVenue(outing.location).label}
                            mapsQuery={outing.location}
                            height={outing.coverUrl ? 92 : 112}
                          />
                        ) : null}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sp.sm, padding: 12, borderTopWidth: cardCoords ? 2 : 0, borderTopColor: t.borderHi }}>
                          <View style={{ flex: 1 }}>
                            <Sans size={10} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>Venue</Sans>
                            <PlaceLink value={outing.location} size={14} color={t.text} />
                            <Sans size={12} color={t.textMute}>{distance !== undefined ? formatOutingDistance(distance, !deviceCoordinates)
                              : latitude == null || longitude == null ? 'Your location is needed for distance' : 'Venue pin needed'}</Sans>
                          </View>
                          <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: isFull ? t.danger : t.invBg }}>
                            <Sans size={11} weight="700" color={t.inv}>
                              {isFull ? 'Full' : spots === 1 ? '1 spot left' : `${spots} spots left`}
                            </Sans>
                          </View>
                        </View>
                      </View>
                    );
                  })()}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sp.sm, paddingHorizontal: sp.md, paddingVertical: 12, borderTopWidth: 2, borderTopColor: t.borderHi, backgroundColor: t.surface }}>
                  <Sans size={13} weight="600" color={t.textMute}>{outing.attendees} going</Sans>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Share outing: ${outing.title}`}
                      onPress={() => { void shareContent('outing', outing.id, outing.title); }}
                      style={{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface }}>
                      <Sans size={12} weight="700" color={t.text}>Share</Sans>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy }}
                      disabled={disabled} onPress={access.canJoin ? () => void join(outing.id, access.kind === 'invited') : openDetails}
                      style={{ minHeight: 38, justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, paddingHorizontal: 16, backgroundColor: access.canJoin ? t.invBg : t.surface, opacity: disabled ? 0.6 : 1 }}>
                      <Sans size={12} weight="700" color={access.canJoin ? t.inv : t.text}>{busy ? 'Saving…' : access.label}</Sans>
                    </Pressable>
                  </View>
                </View>
              </NeoCard>
            );
          }}
        />
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel="Create outing" onPress={() => navigation.navigate('CreateOuting')}
        style={{ position: 'absolute', right: sp.lg, bottom: sp.lg, width: 56, height: 56, borderRadius: 28,
          backgroundColor: t.invBg, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi,
          alignItems: 'center', justifyContent: 'center', elevation: 5 }}>
        <FeedGlyph name="add" color={t.inv} size={24} />
      </Pressable>

      {notice ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ borderRadius: 12, position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}

    </View>
  );
}
