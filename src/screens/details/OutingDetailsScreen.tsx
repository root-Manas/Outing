import { useActivityCatalog } from '../../services/activityService';
import React, { useEffect, useState, useRef } from 'react';
import { View, ScrollView, Pressable, Text, Modal, Share, TextInput, Animated, Easing, Linking } from 'react-native';
import Svg, { Defs, Pattern, Path, Rect, Circle } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { Header } from '../../components/Header';
import { navigateToChatThread } from '../../navigation/routeHelpers';
import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import { sp } from '../../theme/tokens';
import { MONTH_SHORT } from '../../data/catalog';
import { Validation } from '../../services/validation';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../services/supabaseClient';
import { joinOuting, useOutingInvitations } from '../../services/outingAttendance';
import { useOutingClock } from '../../services/useOutingClock';
import { useAppStore } from '../../store/appStore';

const BackArrowIcon = ({ color }: { color: string }) => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path d="M15 18L9 12L15 6" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const ChevronRightIcon = ({ color, size = 18 }: { color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M9 18L15 12L9 6" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const ChatBubbleIcon = ({ color }: { color: string }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 11.5C21 16.1944 16.9706 20 12 20C10.5142 20 9.11277 19.6584 7.87868 19.0528L3 20L4.395 16.28C3.512 14.872 3 13.241 3 11.5C3 6.80558 7.02944 3 12 3C16.9706 3 21 6.80558 21 11.5Z"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const MapPinIcon = ({ color }: { color: string }) => (
  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 21C16 17 19 13.4183 19 10C19 6.13401 15.866 3 12 3C8.13401 3 5 6.13401 5 10C5 13.4183 8 17 12 21Z"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Circle cx={12} cy={10} r={2.5} stroke={color} strokeWidth={2} />
  </Svg>
);

const ClockIcon = ({ color }: { color: string }) => (
  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2} />
    <Path d="M12 7V12L15 14" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const UsersIcon = ({ color }: { color: string }) => (
  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
    <Path
      d="M16 21V19C16 17.3431 14.6569 16 13 16H6C4.34315 16 3 17.3431 3 19V21"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
    <Circle cx={9.5} cy={9} r={3.5} stroke={color} strokeWidth={2} />
    <Path d="M21 21V19C21 17.6 20 16.4 18.7 16.1" stroke={color} strokeWidth={2} strokeLinecap="round" />
    <Path d="M16.5 5.6C17.8 6 18.7 7.2 18.7 8.6C18.7 10 17.8 11.2 16.5 11.6" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);

const AbstractMap = () => {
  const { t } = useTheme();
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 2000,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        })
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [pulseAnim]);

  return (
    <View style={{ flex: 1, backgroundColor: t.surfaceHigh, overflow: 'hidden' }}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <Path d="M 20 0 L 0 0 0 20" fill="none" stroke={t.border} strokeWidth="1" strokeDasharray="2,2" />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#grid)" />
        <Path d="M-50,50 Q100,0 250,80 T450,50" fill="none" stroke={t.border} strokeWidth="12" opacity="0.5" />
        <Path d="M50,-20 L150,200" fill="none" stroke={t.border} strokeWidth="8" opacity="0.4" />
      </Svg>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={{
          position: 'absolute',
          width: 60,
          height: 60,
          borderRadius: 30,
          backgroundColor: t.accent,
          opacity: pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] }),
          transform: [{ scale: pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1.5] }) }]
        }} />
        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.accent, borderWidth: 2, borderColor: t.bg, shadowColor: t.shadow, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3, elevation: 3 }} />
      </View>
    </View>
  );
};

export function OutingDetailsScreen({ navigation, route }: any) {
  const { t } = useTheme();
  const now = useOutingClock();
  const invitations = useOutingInvitations();
  const sessionUid = useAppStore(s => s.session?.user?.id);
  const { outingId } = route.params || {};

  const currentUserId = useAppStore((s) => s.currentUserId);
  const currentUserUid = useAppStore((s) => s.currentUserUid);
  const profile = useAppStore((s) => s.profile);
  const outing = useAppStore((s) => s.outings.find((item) => item.id === outingId));
  const outingChatGroup = useAppStore((s) =>
    outing ? s.chatGroups.find((g) => g.name.trim().toLowerCase() === outing.title.trim().toLowerCase()) : undefined
  );
  const getOutingStatus = useAppStore((s) => s.getOutingStatus);
  const isUserInvited = useAppStore((s) => s.isUserInvited);
  const outingParticipants = useAppStore((s) => s.outingParticipants);
  const rsvpOuting = useAppStore((s) => s.rsvpOuting);
  const acceptInvitation = useAppStore((s) => s.acceptInvitation);
  const getPendingOutingRequests = useAppStore((s) => s.getPendingOutingRequests);
  const approveOutingRequest = useAppStore((s) => s.approveOutingRequest);
  const declineOutingRequest = useAppStore((s) => s.declineOutingRequest);
  const updateOuting = useAppStore((s) => s.updateOuting);

  const [consentVisible, setConsentVisible] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [hostActionBusyId, setHostActionBusyId] = useState<string | number | null>(null);

  const [attendeesVisible, setAttendeesVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportReason, setReportReason] = useState<string | null>(null);
  const [reportInput, setReportInput] = useState('');
  const [editVisible, setEditVisible] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editDetails, setEditDetails] = useState('');
  const [editMax, setEditMax] = useState('10');
  const [editVisibility, setEditVisibility] = useState<'public' | 'private'>('public');
  const [editJoinMode, setEditJoinMode] = useState<'instant' | 'host_review'>('instant');

  const activityCatalog = useActivityCatalog(outing ? [outing.activity] : []);
  const activity = activityCatalog.find(item => item.id === outing?.activity);
  const status = outing ? getOutingStatus(outing.id, currentUserId) : null;
  const invited = outing ? (invitations.has(outing.id) || isUserInvited(outing.id, currentUserId)) : false;
  const isHost = outing ? (outing.createdBy === currentUserId || (!!outing.hostUserId && outing.hostUserId === currentUserUid)) : false;

  const [pendingRows, setPendingRows] = useState<{user_id: string; display_name: string}[]>([]);
  const [requestsError, setRequestsError] = useState(false);
  useFocusEffect(React.useCallback(() => {
    let active = true;
    setPendingRows([]);
    setRequestsError(false);
    if (sessionUid && isHost && outingId) {
      void (async () => {
        try {
          const { data, error } = await supabase.rpc('get_outing_requests_v1', { p_outing: outingId });
          if (error) throw error;
          if (active) setPendingRows(data || []);
        } catch {
          if (active) setRequestsError(true);
        }
      })();
    }
    return () => { active = false; };
  }, [outingId, isHost, sessionUid]));

  const participantMap = outing ? (outingParticipants[outing.id] || {}) : {};
  const confirmedIds = Object.entries(participantMap)
    .filter(([, status]) => status === 'confirmed')
    .map(([id]) => Number(id));

  const getFallbackPerson = (id: number) => {
    if (id === currentUserId) {
      return {
        id,
        name: profile.name || profile.username || 'You',
        avatar: (profile.initials || 'ME').slice(0, 2).toUpperCase(),
      };
    }
    return { id, name: `Member ${id}`, avatar: '👤' };
  };

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!outing) return;
    setEditTitle(outing.title);
    setEditDate(outing.date);
    setEditTime(outing.time);
    setEditLocation(outing.location);
    setEditDetails(outing.outingDetails);
    setEditMax(String(outing.max || 0));
    setEditVisibility(outing.visibility);
    setEditJoinMode(outing.joinMode);
  }, [outing]);

  if (!outing) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Header back onBack={() => navigation.goBack()} title="Outing Details" />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: sp.lg }}>
          <Syne size={16} style={{ color: t.textDim, marginBottom: 6 }}>Outing unavailable</Syne>
          <Sans size={13} color={t.textDim}>This outing may no longer be active.</Sans>
        </View>
      </View>
    );
  }

  const start = new Date(`${outing.date}T${outing.time}`);
  const hasStarted = start.getTime() < now;
  const ctaLabel = (() => {
    if (hasStarted) return 'Outing has started';
    if (status === 'confirmed') return '✓ Joined';
    if (status === 'pending') return '⌚ Requested';
    if (invited) return 'Join';
    return outing.joinMode === 'host_review' ? 'Request to Join' : 'Join';
  })();

  const confirm = async () => {
    if (!consentChecked) return;
    if (start.getTime() <= Date.now()) {
      setConsentVisible(false);
      setNotice('This outing has already started.');
      return;
    }
    setConsentVisible(false);
    let result;
    try {
      result = sessionUid ? await joinOuting(outing.id) : invited ? acceptInvitation(outing.id, currentUserId) : rsvpOuting(outing.id, currentUserId);
    } catch {
      setNotice('Could not save your RSVP. Please try again.');
      return;
    }

    if (result === 'confirmed') setNotice('Your place is confirmed. You are in!');
    if (result === 'pending') setNotice('Request sent. Waiting for host approval.');
    if (result === 'full') setNotice('This outing is currently full.');
    if (result === 'blocked') setNotice('This outing is no longer available to join.');
    if (result === 'already') setNotice('You are already registered.');
  };

  const pendingRequests = sessionUid
    ? pendingRows.map(row => ({ id: row.user_id, name: row.display_name }))
    : getPendingOutingRequests(outing.id).map(id => getFallbackPerson(id));

  const reviewRequest = async (member: string | number, approve: boolean) => {
    setHostActionBusyId(member);
    try {
      let result;
      if (typeof member === 'string') {
        const { data, error } = await supabase.rpc('change_outing_attendance_v1', {
          p_outing: outing.id, p_member: member, p_approve: approve,
        });
        if (error) throw error;
        result = data;
        if (result === 'confirmed' || result === 'declined' || result === 'not_pending') {
          setPendingRows(rows => rows.filter(row => row.user_id !== member));
        }
        await useAppStore.getState().syncBackendData({ force: true }).catch(() => undefined);
      } else {
        result = approve ? approveOutingRequest(outing.id, member, currentUserId) : declineOutingRequest(outing.id, member, currentUserId);
      }
      if (result === 'confirmed') setNotice('Request approved and member added.');
      if (result === 'declined') setNotice('Request declined.');
      if (result === 'full') setNotice('Cannot approve. Capacity is full.');
      if (result === 'not_pending') setNotice('Request is no longer pending.');
      if (result === 'blocked') setNotice('This request can no longer be changed.');
    } catch {
      setNotice('Could not update this request. Please try again.');
    } finally {
      setHostActionBusyId(null);
    }
  };

  const onShare = async () => {
    try {
      await Share.share({
        message: `Check out ${outing?.title} at ${outing?.location} on Outing!`,
      });
    } catch {
      setNotice('Error sharing outing.');
    }
  };

  const submitReport = async () => {
    if (!reportReason) return;
    const subject = encodeURIComponent(`Outing report #${outing.id}: ${reportReason}`);
    const body = encodeURIComponent([outing.title, reportReason, reportInput].join('\n\n'));
    try {
      await Linking.openURL(`mailto:support@outing.app?subject=${subject}&body=${body}`);
      setReportVisible(false);
      setNotice('Send the report from your email app.');
    } catch {
      setReportVisible(false);
      setNotice('Could not open email. Contact support@outing.app.');
    }
  };

  const onOrganizerPress = () => {
    if (!outing) return;
    if (outing.createdBy === currentUserId || (!!outing.hostUserId && outing.hostUserId === currentUserUid)) {
      navigation.navigate('Main', { screen: 'MeTab' });
      return;
    }
    if (outing.hostUserId) {
      navigation.navigate('UserDetails', { userUid: outing.hostUserId, userId: outing.createdBy });
      return;
    }
    navigation.navigate('UserDetails', { userId: outing.createdBy });
  };

  const onSaveEdit = async () => {
    if (!outing || !isHost || editBusy) return;
    const title = editTitle.trim();
    const location = editLocation.trim();
    const details = editDetails.trim();
    const max = Number(editMax);
    if (!title || !editDate || !editTime || !location) {
      setNotice('Please complete all required fields.');
      return;
    }
    const invalidField = [Validation.outingTitle(title), Validation.outingDate(editDate, editTime), Validation.maxAttendees(max)].find(result => !result.isValid);
    if (invalidField?.error) {
      setNotice(invalidField.error);
      return;
    }
    if (!Number.isInteger(max) || max < outing.attendees) {
      setNotice('Capacity must be a whole number and cover all attendees.');
      return;
    }
    setEditBusy(true);
    try {
      if (sessionUid) {
        const { error } = await supabase.rpc('edit_outing_v1', {
          p_outing: outing.id, p_title: title, p_start_time: new Date(`${editDate}T${editTime}`).toISOString(),
          p_location: location, p_details: details, p_private: editVisibility === 'private',
          p_join_mode: editJoinMode, p_capacity: max,
        });
        if (error) throw error;
        await useAppStore.getState().syncBackendData({ force: true }).catch(() => undefined);
      } else {
        const result = await updateOuting(outing.id, { title, activity: outing.activity, date: editDate,
          time: editTime, location, outingDetails: details, visibility: editVisibility, joinMode: editJoinMode, max });
        if (result.error) throw new Error(result.error);
      }
    } catch (error) {
      setNotice((error as { message?: string })?.message || 'Could not update outing.');
      return;
    } finally {
      setEditBusy(false);
    }
    setEditVisible(false);
    setNotice('Outing updated.');
  };

  const spotsLeft = Math.max(0, outing.max - outing.attendees);
  const canOpenChat = Boolean(outingChatGroup || outing.hostUserId);
  const openGroupChat = () => {
    if (outingChatGroup) {
      navigation.navigate('Main', { screen: 'ChatTab', params: { groupId: outingChatGroup.id } });
      return;
    }
    if (outing.hostUserId) {
      navigateToChatThread(navigation, outing.hostUserId);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: isHost ? 40 : 112 }} bounces={false} showsVerticalScrollIndicator={false}>
        <View
          style={{
            paddingTop: 56,
            paddingBottom: sp.xl,
            paddingHorizontal: sp.lg,
            backgroundColor: t.surface,
            borderBottomWidth: 1,
            borderBottomColor: t.border,
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {activity?.emoji ? (
            <Text style={{ position: 'absolute', right: -16, top: 44, fontSize: 156, opacity: 0.08, color: t.text }}>
              {activity.emoji}
            </Text>
          ) : null}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 10, marginBottom: sp.lg }}>
            <Pressable
              onPress={() => navigation.goBack()}
              accessibilityLabel="Go back"
              style={{
                width: 40,
                height: 40,
                backgroundColor: t.surfaceHigh,
                borderWidth: 1,
                borderColor: t.border,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <BackArrowIcon color={t.text} />
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp.sm }}>
              <Pressable
                onPress={onShare}
                style={{
                  height: 40,
                  paddingHorizontal: 14,
                  backgroundColor: t.surfaceHigh,
                  borderWidth: 1,
                  borderColor: t.border,
                  borderRadius: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sans size={12} weight="700" color={t.text}>Share</Sans>
              </Pressable>
              {isHost ? (
                <Pressable
                  onPress={() => setEditVisible(true)}
                  accessibilityLabel="Edit outing"
                  style={{
                    minWidth: 40,
                    height: 40,
                    paddingHorizontal: 14,
                    backgroundColor: t.invBg,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Sans size={12} weight="700" color={t.inv}>Edit</Sans>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: sp.md, alignItems: 'center' }}>
            <View
              style={{
                width: 68,
                height: 78,
                backgroundColor: t.surfaceHigh,
                borderWidth: 1,
                borderColor: t.borderHi,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: t.shadow,
                shadowOffset: { width: 0, height: 3 },
                shadowOpacity: 0.12,
                shadowRadius: 6,
                elevation: 2,
              }}
            >
              <Sans size={11} weight="700" color={t.accent} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 2 }}>
                {MONTH_SHORT[start.getMonth()]}
              </Sans>
              <Syne size={26} style={{ color: t.text }}>{start.getDate()}</Syne>
            </View>

            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {activity?.label ? (
                  <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Sans size={10} weight="700" color={t.textSub} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      {activity.emoji ? `${activity.emoji} ` : ''}{activity.label}
                    </Sans>
                  </View>
                ) : null}
                {outing.visibility === 'private' ? (
                  <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 0.5 }}>PRIVATE</Sans>
                  </View>
                ) : null}
                <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                  <Sans size={10} weight="700" color={t.accent} style={{ letterSpacing: 0.5 }}>
                    {outing.joinMode === 'host_review' ? 'HOST APPROVAL' : 'INSTANT JOIN'}
                  </Sans>
                </View>
              </View>
              <Syne size={26} style={{ color: t.text, lineHeight: 31 }}>{outing.title}</Syne>
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg, flexDirection: 'row', gap: sp.sm }}>
          <View
            style={{
              flex: 1,
              backgroundColor: t.surface,
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 14,
              padding: sp.md,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <ClockIcon color={t.textDim} />
              <Sans size={11} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>Time</Sans>
            </View>
            <Syne size={15} style={{ color: t.text }}>{outing.time}</Syne>
            <Sans size={12} color={hasStarted ? t.danger : t.textMute} style={{ marginTop: 3 }}>
              {hasStarted ? 'Started' : outing.date}
            </Sans>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: t.surface,
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 14,
              padding: sp.md,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <UsersIcon color={t.textDim} />
              <Sans size={11} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>Spots & Access</Sans>
            </View>
            <Syne size={15} style={{ color: spotsLeft === 0 ? t.danger : t.accent }}>
              {spotsLeft === 0 ? 'Full' : `${spotsLeft} of ${outing.max} left`}
            </Syne>
            <Sans size={12} color={t.textMute} style={{ marginTop: 3 }}>
              {outing.visibility === 'private' ? 'Private' : 'Public'} · {outing.joinMode === 'host_review' ? 'Approval' : 'Instant'}
            </Sans>
          </View>
        </View>

        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.md }}>
          <Pressable
            disabled={!canOpenChat}
            onPress={openGroupChat}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: sp.md,
              backgroundColor: pressed ? t.surface : t.surfaceHigh,
              borderWidth: 1.5,
              borderColor: canOpenChat ? t.borderHi : t.border,
              borderRadius: 16,
              padding: sp.md,
              opacity: canOpenChat ? 1 : 0.45,
              shadowColor: t.shadow,
              shadowOffset: { width: 0, height: 3 },
              shadowOpacity: 0.1,
              shadowRadius: 6,
              elevation: 2,
            })}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                backgroundColor: t.invBg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ChatBubbleIcon color={t.inv} />
            </View>
            <View style={{ flex: 1 }}>
              <Syne size={15} style={{ color: t.text }}>Open Group Chat</Syne>
              <Sans size={12} color={t.textMute} style={{ marginTop: 2 }}>
                {outingChatGroup
                  ? 'Coordinate plans, ETA & updates with the crew'
                  : outing.hostUserId
                  ? 'Message the host & coordinate details'
                  : 'Chat unavailable for this outing'}
              </Sans>
            </View>
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: t.surface,
                borderWidth: 1,
                borderColor: t.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ChevronRightIcon color={t.text} size={16} />
            </View>
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg }}>
          <Sans size={11} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: sp.sm }}>
            Venue
          </Sans>
          <Pressable
            onPress={() => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(outing.location)}`)}
            style={{
              backgroundColor: t.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: t.border,
              overflow: 'hidden',
              shadowColor: t.shadow,
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.08,
              elevation: 1,
            }}
          >
            <View style={{ height: 120 }}>
              <AbstractMap />
            </View>
            <View
              style={{
                padding: sp.md,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: sp.sm,
                borderTopWidth: 1,
                borderTopColor: t.border,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp.sm, flex: 1 }}>
                <MapPinIcon color={t.accent} />
                <Syne size={15} style={{ color: t.text, flex: 1 }} numberOfLines={1}>
                  {outing.location}
                </Syne>
              </View>
              <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
                <Sans size={11} weight="700" color={t.accent}>Maps ↗</Sans>
              </View>
            </View>
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg }}>
          <Sans size={11} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: sp.sm }}>
            About This Outing
          </Sans>
          <View
            style={{
              backgroundColor: t.surface,
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 16,
              padding: sp.md,
            }}
          >
            <Sans size={14} color={t.textSub} style={{ lineHeight: 22 }}>
              {outing.outingDetails || 'No additional details shared yet.'}
            </Sans>
          </View>
        </View>

        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg }}>
          <Sans size={11} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: sp.sm }}>
            Host & Crew
          </Sans>
          <View
            style={{
              backgroundColor: t.surface,
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 16,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: sp.md,
                borderBottomWidth: 1,
                borderBottomColor: t.border,
              }}
            >
              <Pressable onPress={onOrganizerPress} style={{ flexDirection: 'row', alignItems: 'center', gap: sp.md, flex: 1 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}>
                  <Sans size={20}>{getFallbackPerson(outing.createdBy).avatar}</Sans>
                </View>
                <View style={{ flex: 1 }}>
                  <Syne size={15} style={{ color: t.text }}>{outing.host || getFallbackPerson(outing.createdBy).name}</Syne>
                  <Sans size={12} weight="600" color={t.accent}>Host</Sans>
                </View>
              </Pressable>
              {!isHost ? (
                <Pressable
                  disabled={!outing.hostUserId}
                  onPress={() => {
                    if (outing.hostUserId) navigateToChatThread(navigation, outing.hostUserId);
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 20,
                    backgroundColor: t.surfaceHigh,
                    borderWidth: 1,
                    borderColor: t.borderHi,
                    opacity: outing.hostUserId ? 1 : 0.4,
                  }}
                >
                  <Sans size={12} weight="700" color={t.text}>Message Host</Sans>
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => setAttendeesVisible(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: sp.md,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                {confirmedIds.length > 0 ? (
                  <View style={{ flexDirection: 'row', marginRight: 12 }}>
                    {confirmedIds.slice(0, 5).map((id, i) => {
                      const person = getFallbackPerson(id);
                      if (!person) return null;
                      return (
                        <View
                          key={person.id}
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 18,
                            backgroundColor: t.surfaceHigh,
                            borderWidth: 2,
                            borderColor: t.surface,
                            marginLeft: i > 0 ? -10 : 0,
                            alignItems: 'center',
                            justifyContent: 'center',
                            zIndex: 10 - i,
                          }}
                        >
                          <Sans size={12} weight="700" color={t.text}>{person.avatar}</Sans>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
                <View>
                  <Sans size={14} weight="600" color={t.text}>
                    {outing.attendees} {outing.attendees === 1 ? 'person' : 'people'} joined
                  </Sans>
                  <Sans size={12} color={spotsLeft === 0 ? t.danger : t.textMute}>
                    {spotsLeft === 0 ? 'Capacity reached' : `${spotsLeft} spots remaining`}
                  </Sans>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Sans size={12} weight="700" color={t.accent}>View Crew</Sans>
                <ChevronRightIcon color={t.accent} size={15} />
              </View>
            </Pressable>
          </View>
        </View>

        {isHost ? (
          <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg }}>
            <Sans size={11} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: sp.sm }}>
              Join Requests
            </Sans>
            {pendingRequests.length === 0 ? (
              <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 14, padding: sp.md }}>
                <Sans size={13} color={t.textDim}>{requestsError ? 'Could not load requests.' : 'No pending requests.'}</Sans>
              </View>
            ) : (
              pendingRequests.map((person) => {
                const uid = person.id;
                const busy = hostActionBusyId === uid;
                return (
                  <View key={uid} style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 14, padding: sp.md, marginBottom: sp.sm }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <Syne size={14} style={{ color: t.text }}>{person?.name || `Member ${uid}`}</Syne>
                      <Sans size={12} color={t.accent}>Pending</Sans>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <NeoBtn small full onPress={() => reviewRequest(uid, true)} disabled={busy} style={{ flex: 1 }}>Approve</NeoBtn>
                      <NeoBtn small full invert onPress={() => reviewRequest(uid, false)} disabled={busy} style={{ flex: 1 }}>Decline</NeoBtn>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg, flexDirection: 'row', gap: sp.sm }}>
          <NeoBtn small style={{ flex: 1 }} onPress={onShare}>Share Outing</NeoBtn>
          <NeoBtn small style={{ flex: 1 }} invert onPress={() => setReportVisible(true)}>Report Outing</NeoBtn>
        </View>
      </ScrollView>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 92, backgroundColor: t.invBg, borderRadius: 12, padding: 12, zIndex: 10, shadowColor: t.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, elevation: 3 }}>
          <Sans size={13} color={t.inv} style={{ textAlign: 'center' }}>{notice}</Sans>
        </View>
      ) : null}

      {!isHost ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: sp.lg, paddingVertical: sp.md, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg }}>
          <NeoBtn
            full
            invert
            disabled={hasStarted || ctaLabel === '✓ Joined' || ctaLabel === '⌚ Requested'}
            onPress={() => { setConsentChecked(false); setConsentVisible(true); }}
          >
            {ctaLabel}
          </NeoBtn>
        </View>
      ) : null}

      <Modal visible={consentVisible} transparent animationType="fade" onRequestClose={() => setConsentVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Confirm Participation</Syne>
              <Sans size={13} color={t.textSub} style={{ lineHeight: 20 }}>
                Please confirm to continue.
              </Sans>
            </View>
            <View style={{ padding: sp.lg }}>
              <Pressable onPress={() => setConsentChecked((v) => !v)} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: sp.lg }}>
                <View style={{ width: 22, height: 22, borderWidth: 2, borderColor: t.border, backgroundColor: consentChecked ? t.text : t.surface, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                  {consentChecked ? <Text style={{ color: t.bg, fontSize: 14 }}>✓</Text> : null}
                </View>
                <Sans size={13} color={t.textSub} style={{ flex: 1, lineHeight: 20 }}>
                  Confirm joining {outing.title} at {outing.location}.
                </Sans>
              </Pressable>
              <View style={{ flexDirection: 'row', gap: sp.sm }}>
                <NeoBtn full small onPress={() => setConsentVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
                <NeoBtn full small invert onPress={confirm} disabled={!consentChecked} style={{ flex: 1 }}>
                  Confirm
                </NeoBtn>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={attendeesVisible} transparent animationType="slide" onRequestClose={() => setAttendeesVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <View style={{ height: '80%', backgroundColor: t.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: sp.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: sp.lg }}>
              <Syne size={20} style={{ color: t.text }}>Crew</Syne>
              <Pressable onPress={() => setAttendeesVisible(false)} style={{ padding: 8 }}>
                <Syne size={18} style={{ color: t.textDim }}>✕</Syne>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: sp.md, paddingBottom: 40 }}>
              {confirmedIds.map(uid => {
                const person = getFallbackPerson(uid);
                if (!person) return null;
                return (
                  <View key={uid} style={{ flexDirection: 'row', alignItems: 'center', gap: sp.md, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.border }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center' }}>
                      <Sans size={20}>{person.avatar}</Sans>
                    </View>
                    <View>
                      <Syne size={16} style={{ color: t.text }}>{person.name}</Syne>
                      <Sans size={13} color={t.textDim}>Verified Member</Sans>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={reportVisible} transparent animationType="fade" onRequestClose={() => setReportVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderRadius: 12, padding: sp.lg }}>
            <Syne size={20} style={{ color: t.text, marginBottom: sp.md }}>Report Outing</Syne>
            
            <View style={{ gap: sp.sm, marginBottom: sp.lg }}>
              {['Spam or Scam', 'Inappropriate Content', 'Safety Concern', 'Other'].map(r => (
                <Pressable key={r} onPress={() => setReportReason(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: reportReason === r ? t.text : t.border, alignItems: 'center', justifyContent: 'center' }}>
                    {reportReason === r && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.text }} />}
                  </View>
                  <Sans size={15} color={t.text}>{r}</Sans>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 8, padding: 12, height: 80, color: t.text, textAlignVertical: 'top', marginBottom: sp.lg }}
              placeholder="Additional feedback (optional)..."
              placeholderTextColor={t.textDim}
              multiline
              value={reportInput}
              onChangeText={setReportInput}
            />

            <View style={{ flexDirection: 'row', gap: sp.sm }}>
              <NeoBtn full small onPress={() => setReportVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
              <NeoBtn full small invert onPress={submitReport} disabled={!reportReason} style={{ flex: 1 }}>Open email</NeoBtn>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={isHost && editVisible} transparent animationType="slide" onRequestClose={() => setEditVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '85%' }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Syne size={18} style={{ color: t.text }}>Edit Outing</Syne>
              <Pressable onPress={() => setEditVisible(false)}><Sans size={13} weight="700" color={t.textDim}>Close</Sans></Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: sp.lg, gap: 10 }}>
              <TextInput value={editTitle} onChangeText={setEditTitle} placeholder="Title" placeholderTextColor={t.textDim} style={{ borderWidth: 1, borderColor: t.border, padding: 12, color: t.text, backgroundColor: t.surface }} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput value={editDate} onChangeText={setEditDate} placeholder="YYYY-MM-DD" placeholderTextColor={t.textDim} style={{ flex: 1, borderWidth: 1, borderColor: t.border, padding: 12, color: t.text, backgroundColor: t.surface }} />
                <TextInput value={editTime} onChangeText={setEditTime} placeholder="HH:MM" placeholderTextColor={t.textDim} style={{ flex: 1, borderWidth: 1, borderColor: t.border, padding: 12, color: t.text, backgroundColor: t.surface }} />
              </View>
              <TextInput value={editLocation} onChangeText={setEditLocation} placeholder="Location" placeholderTextColor={t.textDim} style={{ borderWidth: 1, borderColor: t.border, padding: 12, color: t.text, backgroundColor: t.surface }} />
              <TextInput value={editDetails} onChangeText={setEditDetails} multiline placeholder="Details" placeholderTextColor={t.textDim} style={{ borderWidth: 1, borderColor: t.border, padding: 12, color: t.text, backgroundColor: t.surface, minHeight: 96, textAlignVertical: 'top' }} />
              <TextInput value={editMax} onChangeText={setEditMax} keyboardType="number-pad" placeholder="Capacity" placeholderTextColor={t.textDim} style={{ borderWidth: 1, borderColor: t.border, padding: 12, color: t.text, backgroundColor: t.surface }} />

              <View style={{ marginTop: 6 }}>
                <Sans size={11} color={t.textDim} style={{ marginBottom: 8 }}>Visibility</Sans>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <NeoBtn small invert={editVisibility !== 'public'} onPress={() => setEditVisibility('public')} style={{ flex: 1 }}>Public</NeoBtn>
                  <NeoBtn small invert={editVisibility !== 'private'} onPress={() => setEditVisibility('private')} style={{ flex: 1 }}>Private</NeoBtn>
                </View>
              </View>

              <View style={{ marginTop: 6 }}>
                <Sans size={11} color={t.textDim} style={{ marginBottom: 8 }}>Join Policy</Sans>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <NeoBtn small invert={editJoinMode !== 'instant'} onPress={() => setEditJoinMode('instant')} style={{ flex: 1 }}>Instant</NeoBtn>
                  <NeoBtn small invert={editJoinMode !== 'host_review'} onPress={() => setEditJoinMode('host_review')} style={{ flex: 1 }}>Host Review</NeoBtn>
                </View>
              </View>

              {notice ? <Sans size={13} color={t.danger}>{notice}</Sans> : null}
              <NeoBtn full onPress={() => void onSaveEdit()} disabled={editBusy} style={{ marginTop: 10 }}>
                {editBusy ? 'Saving...' : 'Save Changes'}
              </NeoBtn>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
