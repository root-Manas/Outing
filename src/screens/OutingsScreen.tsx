import { useActivityCatalog } from '../services/activityService';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Text, Modal, RefreshControl } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { DAY_NAMES, MONTH_SHORT, addDays, fmt } from '../data/catalog';
import { NeoCard } from '../components/NeoCard';
import { NeoBtn } from '../components/NeoBtn';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { FadeInUp } from '../components/FadeInUp';
import { useAppStore } from '../store/appStore';

import { joinOuting, useOutingInvitations } from '../services/outingAttendance';
import { useOutingClock } from '../services/useOutingClock';

export function OutingsScreen({ navigation }: any) {
  const { t } = useTheme();
  const now = useOutingClock();
  const signedIn = useAppStore((s) => !!s.session?.user?.id);
  const invitations = useOutingInvitations();
  const today = useMemo(() => new Date(now), [now]);
  const days = useMemo(() => Array.from({ length: 90 }, (_, i) => addDays(today, i)), [today]);
  const [viewMode, setViewMode] = useState<'all' | 'for_you'>('all');
  const [selDate, setSelDate] = useState<string | null>(null);

  const currentUserId = useAppStore((s) => s.currentUserId);
  const outings = useAppStore((s) => s.outings);
  const activityCatalog = useActivityCatalog(outings.map((item) => item.activity));
  const outingParticipants = useAppStore((s) => s.outingParticipants);
  const canSeeOuting = useAppStore((s) => s.canSeeOuting);
  const getOutingStatus = useAppStore((s) => s.getOutingStatus);
  const isUserInvited = useAppStore((s) => s.isUserInvited);
  const rsvpOuting = useAppStore((s) => s.rsvpOuting);
  const acceptInvitation = useAppStore((s) => s.acceptInvitation);
  const follows = useAppStore((s) => s.follows);
  const groups = useAppStore((s) => s.groups);
  const groupMembers = useAppStore((s) => s.groupMembers);
  const syncBackendData = useAppStore((s) => s.syncBackendData);

  const [consentVisible, setConsentVisible] = useState(false);
  const [pendingOutingId, setPendingOutingId] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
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
    const preferredActivities = new Set(groups.filter((g) => userGroupIds.includes(g.id)).map((g) => g.activity));
    // People in the user's social graph
    const followSet = new Set(follows);

    return (o: (typeof outings)[0]) => {
      let score = 0;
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
      const daysAway = Math.max(0, (new Date(`${o.date}T${o.time}`).getTime() - Date.now()) / 86400000);
      if (daysAway <= 7) score += 20;
      else if (daysAway <= 14) score += 10;
      return score;
    };
  }, [currentUserId, follows, groupMembers, groups]);

  const scopedOutings = useMemo(
    () =>
      outings.filter(
        (outing) =>
          new Date(`${outing.date}T${outing.time}`).getTime() >= now &&
          (invitations.has(outing.id) || canSeeOuting(outing.id, currentUserId)),
      ),
    [canSeeOuting, currentUserId, invitations, now, outings],
  );

  const datesWithOutings = useMemo(() => {
    const set = new Set<string>();
    for (const outing of scopedOutings) {
      if (viewMode === 'for_you' && scoreOuting(outing) <= 0) continue;
      set.add(outing.date);
    }
    return set;
  }, [scopedOutings, scoreOuting, viewMode]);

  const visibleOutings = useMemo(() => {
    const dateFiltered = selDate ? scopedOutings.filter((outing) => outing.date === selDate) : scopedOutings;
    if (viewMode === 'all') {
      return [...dateFiltered].sort((a, b) => `${a.date}-${a.time}`.localeCompare(`${b.date}-${b.time}`));
    }
    return dateFiltered
      .map((o) => ({ ...o, _score: scoreOuting(o) }))
      .filter((o) => o._score > 0)
      .sort((a, b) => b._score - a._score || `${a.date}-${a.time}`.localeCompare(`${b.date}-${b.time}`));
  }, [scopedOutings, scoreOuting, selDate, viewMode]);

  const fmtShortDate = (d: string) => {
    const dt = new Date(`${d}T00:00`);
    return `${DAY_NAMES[dt.getDay()]} ${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]}`;
  };

  const openConsent = (outingId: number) => {
    setPendingOutingId(outingId);
    setConsentChecked(false);
    setConsentVisible(true);
  };

  const confirmAction = async () => {
    if (!pendingOutingId || !consentChecked) return;
    const invited = isUserInvited(pendingOutingId, currentUserId);
    setConsentVisible(false);
    let result;
    try {
      result = signedIn
        ? await joinOuting(pendingOutingId)
        : invited
          ? acceptInvitation(pendingOutingId, currentUserId)
          : rsvpOuting(pendingOutingId, currentUserId);
    } catch {
      setNotice('Could not save your RSVP. Please try again.');
      return;
    }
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
    if (!outing || invitations.has(outing.id)) return 'Join';
    return outing.joinMode === 'host_review' ? 'Request to Join' : 'Join';
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark />
      <View style={{ flex: 1 }}>
        <View
          style={{
            paddingHorizontal: sp.lg,
            paddingTop: sp.md,
            paddingBottom: sp.sm,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: sp.sm,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: t.surface,
              borderWidth: 1.5,
              borderColor: t.border,
              padding: 3,
              gap: 3,
            }}
          >
            {(['all', 'for_you'] as const).map((mode) => {
              const label = mode === 'all' ? 'All' : 'For You';
              const active = viewMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => setViewMode(mode)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                    backgroundColor: active ? t.invBg : 'transparent',
                  }}
                >
                  <Sans size={12} weight="700" color={active ? t.inv : t.textMute} style={{ letterSpacing: 0.2 }}>
                    {label}
                  </Sans>
                </Pressable>
              );
            })}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp.xs }}>
            {selDate ? (
              <Pressable
                onPress={() => setSelDate(null)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  paddingHorizontal: 9,
                  paddingVertical: 5,
                  backgroundColor: t.surfaceHigh,
                  borderWidth: 1,
                  borderColor: t.accent,
                }}
              >
                <Sans size={10} weight="700" color={t.accent} style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>
                  {fmtShortDate(selDate)}
                </Sans>
                <Sans size={10} weight="700" color={t.accent}>✕</Sans>
              </Pressable>
            ) : null}
            <View
              style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                backgroundColor: t.surface,
                borderWidth: 1,
                borderColor: t.border,
              }}
            >
              <Sans size={10} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {visibleOutings.length} {visibleOutings.length === 1 ? 'outing' : 'outings'}
              </Sans>
            </View>
          </View>
        </View>

        <View style={{ borderBottomWidth: 1.5, borderBottomColor: t.border, paddingBottom: sp.sm }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: sp.lg, gap: 6, alignItems: 'center' }}
          >
            <Pressable
              onPress={() => setSelDate(null)}
              style={{
                height: 46,
                paddingHorizontal: 14,
                backgroundColor: selDate === null ? t.invBg : t.surface,
                borderWidth: 1.5,
                borderColor: selDate === null ? t.invBg : t.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Sans size={10} weight="700" color={selDate === null ? t.inv : t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>
                Any
              </Sans>
              <Syne size={12} style={{ color: selDate === null ? t.inv : t.text, marginTop: 1 }}>
                Dates
              </Syne>
            </Pressable>

            {days.map((d) => {
              const key = fmt(d);
              const active = key === selDate;
              const hasOutings = datesWithOutings.has(key);
              return (
                <Pressable
                  key={key}
                  onPress={() => setSelDate((prev) => (prev === key ? null : key))}
                  style={{
                    width: 48,
                    height: 46,
                    backgroundColor: active ? t.invBg : t.surface,
                    borderWidth: 1.5,
                    borderColor: active ? t.invBg : hasOutings ? t.borderHi : t.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 1,
                  }}
                >
                  <Sans
                    size={9}
                    weight="700"
                    color={active ? t.inv : t.textDim}
                    style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}
                  >
                    {DAY_NAMES[d.getDay()]}
                  </Sans>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Syne size={15} style={{ color: active ? t.inv : hasOutings ? t.text : t.textMute }}>
                      {d.getDate()}
                    </Syne>
                    {hasOutings && (
                      <View
                        style={{
                          width: 4,
                          height: 4,
                          backgroundColor: active ? t.accent : t.accent,
                        }}
                      />
                    )}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
          contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}
        >
          {visibleOutings.length === 0 ? (
            <NeoCard style={{ padding: sp.xl, alignItems: 'center' }}>
              <Syne size={15} style={{ color: t.text, marginBottom: 6, textAlign: 'center' }}>
                {selDate
                  ? 'No outings on this date.'
                  : viewMode === 'all'
                    ? 'No outings available right now.'
                    : 'No outings matched for you yet.'}
              </Syne>
              <Sans size={13} color={t.textMute} style={{ textAlign: 'center', marginBottom: selDate ? sp.md : 0 }}>
                {selDate
                  ? 'Try another date or clear the filter to browse all upcoming outings.'
                  : 'Check back shortly or create a new outing.'}
              </Sans>
              {selDate ? (
                <NeoBtn small onPress={() => setSelDate(null)}>
                  Show All Dates
                </NeoBtn>
              ) : null}
            </NeoCard>
          ) : (
            visibleOutings.map((outing, index) => {
              const act = activityCatalog.find((activity) => activity.id === outing.activity);
              const hr = parseInt(outing.time.split(':')[0], 10);
              const mn = outing.time.split(':')[1];
              const ampm = hr >= 12 ? 'PM' : 'AM';
              const hr12 = hr > 12 ? hr - 12 : hr === 0 ? 12 : hr;

              const d = new Date(`${outing.date}T${outing.time}`);
              const dayName = DAY_NAMES[d.getDay()];
              const mth = MONTH_SHORT[d.getMonth()];
              const dt = d.getDate();

              const ctaLabel = getCtaLabel(outing.id);
              const disabled = ctaLabel === '✓ Joined' || ctaLabel === '⌚ Requested';
              const hostName = outing.host || 'Host';
              const spotsLeft = Math.max(0, outing.max - outing.attendees);
              const isFull = spotsLeft === 0;
              const isUrgent = spotsLeft > 0 && spotsLeft <= 5;

              const participantMap = outingParticipants[outing.id] || {};
              const confirmedIds = Object.entries(participantMap)
                .filter(([, status]) => status === 'confirmed')
                .map(([id]) => Number(id));
              const avatarCount = Math.min(confirmedIds.length, 3);

              return (
                <FadeInUp key={outing.id} delay={Math.min(index, 6) * 60}>
                  <NeoCard
                    onPress={() => navigation.navigate('OutingDetails', { outingId: outing.id })}
                    style={{ marginBottom: sp.md, padding: 0 }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingHorizontal: sp.md,
                        paddingVertical: 10,
                        backgroundColor: t.surfaceHigh,
                        borderBottomWidth: 1,
                        borderBottomColor: t.border,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View
                          style={{
                            paddingHorizontal: 7,
                            paddingVertical: 3,
                            backgroundColor: t.invBg,
                          }}
                        >
                          <Sans size={10} weight="700" color={t.inv} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
                            {dayName} {dt} {mth}
                          </Sans>
                        </View>
                        <View
                          style={{
                            paddingHorizontal: 7,
                            paddingVertical: 3,
                            backgroundColor: t.surface,
                            borderWidth: 1,
                            borderColor: t.border,
                          }}
                        >
                          <Sans size={10} weight="700" color={t.textSub}>
                            {String(hr12).padStart(2, '0')}:{mn} {ampm}
                          </Sans>
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {outing.visibility === 'private' && (
                          <View
                            style={{
                              backgroundColor: t.surface,
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              borderWidth: 1,
                              borderColor: t.borderHi,
                            }}
                          >
                            <Sans size={9} weight="700" color={t.textSub} style={{ letterSpacing: 0.5 }}>
                              PVT
                            </Sans>
                          </View>
                        )}
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            backgroundColor: t.surface,
                            borderWidth: 1,
                            borderColor: t.border,
                          }}
                        >
                          {act?.emoji ? <Text style={{ fontSize: 12 }}>{act.emoji}</Text> : null}
                          <Sans size={10} weight="600" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>
                            {act?.label || outing.activity}
                          </Sans>
                        </View>
                      </View>
                    </View>

                    <View style={{ padding: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
                      <Syne size={19} style={{ color: t.text, marginBottom: 4 }} numberOfLines={2}>
                        {outing.title}
                      </Syne>
                      <Sans size={12} color={t.textMute} style={{ marginBottom: 12 }} numberOfLines={1}>
                        Hosted by <Sans size={12} weight="600" color={t.textSub}>{hostName}</Sans>
                      </Sans>

                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: sp.sm,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          backgroundColor: t.bg,
                          borderWidth: 1,
                          borderColor: t.border,
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Sans size={9} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 1 }}>
                            Venue
                          </Sans>
                          <Sans size={13} weight="600" color={t.text} numberOfLines={1}>
                            {outing.location}
                          </Sans>
                        </View>

                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            backgroundColor: t.surfaceHigh,
                            borderWidth: 1,
                            borderColor: isFull ? t.danger : isUrgent ? t.accent : t.border,
                          }}
                        >
                          <Sans
                            size={11}
                            weight="700"
                            color={isFull ? t.danger : t.accent}
                            style={{ letterSpacing: 0.2 }}
                          >
                            {isFull ? 'Full' : `${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left`}
                          </Sans>
                        </View>
                      </View>
                    </View>

                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: sp.sm,
                        paddingHorizontal: sp.md,
                        paddingVertical: 12,
                        backgroundColor: t.surface,
                      }}
                    >
                      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                        {avatarCount > 0 ? (
                          <>
                            <View style={{ flexDirection: 'row', marginRight: 8 }}>
                              {confirmedIds.slice(0, 3).map((id, i) => (
                                <View
                                  key={id}
                                  style={{
                                    width: 24,
                                    height: 24,
                                    borderRadius: 12,
                                    backgroundColor: t.surfaceHigh,
                                    borderWidth: 1.5,
                                    borderColor: t.borderHi,
                                    marginLeft: i > 0 ? -8 : 0,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    zIndex: 10 - i,
                                  }}
                                >
                                  <Sans size={9} weight="700" color={t.text}>{'👤'}</Sans>
                                </View>
                              ))}
                            </View>
                            <Sans size={12} weight="500" color={t.textSub} numberOfLines={1}>
                              {outing.attendees > 3 ? `+${outing.attendees - 3} going` : `${outing.attendees} going`}
                            </Sans>
                          </>
                        ) : (
                          <Sans size={12} color={t.textMute} numberOfLines={1}>
                            Be the first to join
                          </Sans>
                        )}
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp.xs }}>
                        <NeoBtn
                          small
                          onPress={() => navigation.navigate('OutingDetails', { outingId: outing.id })}
                        >
                          Details
                        </NeoBtn>
                        <NeoBtn
                          small
                          invert={!disabled}
                          disabled={disabled}
                          onPress={() => openConsent(outing.id)}
                        >
                          {ctaLabel}
                        </NeoBtn>
                      </View>
                    </View>
                  </NeoCard>
                </FadeInUp>
              );
            })
          )}
        </ScrollView>
      </View>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
          <Sans size={12} color={t.bg}>{notice}</Sans>
        </View>
      ) : null}

      <Modal visible={consentVisible} transparent animationType="fade" onRequestClose={() => setConsentVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Confirm Participation</Syne>
              <Sans size={13} color={t.textSub} style={{ lineHeight: 20 }}>
                Please confirm your participation details to complete this request.
              </Sans>
            </View>
            <View style={{ padding: sp.lg }}>
              <Pressable onPress={() => setConsentChecked((v) => !v)} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: sp.lg }}>
                <View style={{ width: 22, height: 22, borderWidth: 2, borderColor: t.border, backgroundColor: consentChecked ? t.text : t.surface, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                  {consentChecked ? <Text style={{ color: t.bg, fontSize: 14 }}>✓</Text> : null}
                </View>
                <Sans size={13} color={t.textSub} style={{ flex: 1, lineHeight: 20 }}>
                  I understand the group guidelines and consent to the participation terms.
                </Sans>
              </Pressable>
              <View style={{ flexDirection: 'row', gap: sp.sm }}>
                <NeoBtn full small onPress={() => setConsentVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
                <NeoBtn full small invert onPress={confirmAction} disabled={!consentChecked} style={{ flex: 1 }}>
                  Confirm
                </NeoBtn>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
