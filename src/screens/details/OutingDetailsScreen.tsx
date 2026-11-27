import { PlaceLink } from '../../components/PlaceLink';
import { OutingCalendar } from '../../components/OutingCalendar';
import { useOutingViewInterest } from '../../services/useOutingViewInterest';
import { OutingVenueInput } from '../../components/OutingVenueInput';
import { venueError } from '../../services/outingVenue';
import { daysToOutingLabel, validNewOutingDate } from '../../services/outingSchedule';
import { shareContent } from '../../services/shareContent';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, Modal, TextInput, Linking, Image } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Header } from '../../components/Header';
import { BackArrow } from '../../components/BackArrow';
import { navigateToChatThread } from '../../navigation/routeHelpers';
import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import { sp } from '../../theme/tokens';
import { MONTH_SHORT } from '../../data/catalog';
import { Validation } from '../../services/validation';
import { useIsFocused } from '@react-navigation/native';
import { supabase } from '../../services/supabaseClient';
import { outingAccess } from '../../services/outingAccess';
import { joinOuting, leaveOuting, useOutingInvitations } from '../../services/outingAttendance';
import { useOutingClock } from '../../services/useOutingClock';
import { useOutingOccupancy } from '../../services/useOutingOccupancy';
import { normalizeMediaUrl, useAppStore, type Outing } from '../../store/appStore';

function OrganizerIdentity({ lookupUid, name, ownPhoto, onPress }: {
  lookupUid?: string; name: string; ownPhoto?: string; onPress: () => void;
}) {
  const { t } = useTheme();
  const [organizer, setOrganizer] = useState<{ name?: string; photo: string }>();
  const [failedPhoto, setFailedPhoto] = useState<string>();
  useEffect(() => {
    if (!lookupUid) return;
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_user_profile_public_v1', { p_user_id: lookupUid });
        const row = data?.[0];
        if (active && !error && row) setOrganizer({ name: row.name || row.username, photo: normalizeMediaUrl(row.avatar_url) });
      } catch { /* The outing still carries the organizer's display name. */ }
    })();
    return () => { active = false; };
  }, [lookupUid]);
  const displayName = organizer?.name || name;
  const photo = ownPhoto || organizer?.photo;
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: sp.md, flex: 1 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, overflow: 'hidden', backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}>
        {photo && photo !== failedPhoto
          ? <Image source={{ uri: photo }} resizeMode="cover" style={{ width: '100%', height: '100%' }} onError={() => setFailedPhoto(photo)} />
          : <Sans size={16} weight="700" color={t.text}>{initials}</Sans>}
      </View>
      <View style={{ flexShrink: 1 }}>
        <Syne size={16} style={{ color: t.text }}>{displayName}</Syne>
        <Sans size={12} weight="600" color={t.accent}>Host</Sans>
      </View>
    </Pressable>
  );
}

export function OutingDetailsScreen({ navigation, route }: any) {
  const { t } = useTheme();
  const now = useOutingClock();
  const invitations = useOutingInvitations();
  const sessionUid = useAppStore(s => s.session?.user?.id);
  const { outingId } = route.params || {};
  useOutingOccupancy(outingId ? String(outingId) : '');

  const currentUserId = useAppStore((s) => s.currentUserId);
  const currentUserUid = useAppStore((s) => s.currentUserUid);
  const profile = useAppStore((s) => s.profile);
  const outing = useAppStore((s) => s.outings.find((item) => item.id === outingId))
    || (sessionUid && route.params.sharedFor === sessionUid ? route.params.sharedOuting as Outing : undefined);
  const status = useAppStore(s => s.outingParticipants[outingId]?.[s.currentUserId]);
  const leaveLocal = useAppStore(s => s.leaveOuting);
  const rsvpOuting = useAppStore((s) => s.rsvpOuting);
  const acceptInvitation = useAppStore((s) => s.acceptInvitation);
  const getPendingOutingRequests = useAppStore((s) => s.getPendingOutingRequests);
  const approveOutingRequest = useAppStore((s) => s.approveOutingRequest);
  const declineOutingRequest = useAppStore((s) => s.declineOutingRequest);
  const updateOuting = useAppStore((s) => s.updateOuting);

  const [withdrawVisible, setWithdrawVisible] = useState(false);
  const [joining, setJoining] = useState(false);
  const joiningLock = React.useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const reviewLock = React.useRef(false);
  const [requestRefresh, setRequestRefresh] = useState(0);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [hostActionBusyId, setHostActionBusyId] = useState<string | number | null>(null);

  const [reportVisible, setReportVisible] = useState(false);
  const [reportReason, setReportReason] = useState<string | null>(null);
  const [reportInput, setReportInput] = useState('');
  const [editVisible, setEditVisible] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editDetails, setEditDetails] = useState('');
  const [editMax, setEditMax] = useState('10');
  const [editVisibility, setEditVisibility] = useState<'public' | 'private'>('public');
  const [editJoinMode, setEditJoinMode] = useState<'instant' | 'host_review'>('instant');

  const access = outing && outingAccess(outing, { userId: currentUserId, uid: sessionUid ?? currentUserUid, status,
    invited: invitations.has(outing.id), now });
  const isHost = access?.kind === 'host';
  const hasStarted = outing ? !(new Date(outing.date + 'T' + outing.time).getTime() > now) : true;
  const [pendingRows, setPendingRows] = useState<{user_id: string; display_name: string}[]>([]);
  const [requestsError, setRequestsError] = useState(false);
  const focused = useIsFocused();
  useOutingViewInterest(sessionUid, outing?.id, outing?.activity,
    focused && !!access && access.kind !== 'private' && !isHost && !hasStarted && !editVisible && !reportVisible && !withdrawVisible);
  useEffect(() => {
    if (!focused) return;
    let active = true;
    setPendingRows([]);
    setRequestsError(false);
    setLoadingRequests(!!sessionUid && isHost && !!outingId && !hasStarted);
    if (sessionUid && isHost && outingId && !hasStarted) {
      void (async () => {
        try {
          const { data, error } = await supabase.rpc('get_outing_requests_v1', { p_outing: outingId });
          if (error) throw error;
          if (active) setPendingRows(data || []);
        } catch {
          if (active) setRequestsError(true);
        } finally {
          if (active) setLoadingRequests(false);
        }
      })();
    }
    return () => { active = false; };
  }, [focused, outingId, isHost, sessionUid, requestRefresh, hasStarted]);

  const getFallbackPerson = (id: number) => {
    if (id === currentUserId) {
      return {
        id,
        name: profile.name || profile.username || 'You',
      };
    }
    return { id, name: `Member ${id}` };
  };

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const openEdit = () => {
    if (!outing) return;
    setEditTitle(outing.title);
    setEditDate(outing.date);
    setEditTime(outing.time);
    setEditLocation(outing.location);
    setEditDetails(outing.outingDetails);
    setEditMax(String(outing.max || 0));
    setEditVisibility(outing.visibility);
    setEditJoinMode(outing.joinMode);
    setEditVisible(true);
  };

  if (!outing || !access || access.kind === 'private') {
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
  const editSchedule = (() => {
    const parsed = new Date(`${editDate}T${editTime}`);
    return Number.isNaN(parsed.getTime()) ? start : parsed;
  })();
  const setEditSchedule = (next: Date) => {
    const pad = (value: number) => String(value).padStart(2, '0');
    setEditDate(`${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`);
    setEditTime(`${pad(next.getHours())}:${pad(next.getMinutes())}`);
  };
  const withdrawLabel = access.kind === 'joined' ? 'Leave outing' : access.kind === 'pending' ? 'Withdraw request' : 'Decline invitation';

  const confirm = async () => {
    if (joiningLock.current || !access.canJoin) return;
    if (start.getTime() <= Date.now()) {
      setNotice('This outing has already started.');
      return;
    }
    joiningLock.current = true;
    setJoining(true);
    setNotice(null);
    let result;
    try {
      result = sessionUid ? await joinOuting(outing.id) : access.kind === 'invited' ? acceptInvitation(outing.id, currentUserId) : rsvpOuting(outing.id, currentUserId);
    } catch {
      setNotice('Could not save your RSVP. Please try again.');
      return;
    } finally { joiningLock.current = false; setJoining(false); }

    if (result === 'full') setNotice('This outing is currently full.');
    if (result === 'blocked') setNotice('This outing is no longer available to join.');
  };

  const withdraw = async () => {
    if (joiningLock.current || !access.canWithdraw) return;
    joiningLock.current = true;
    setJoining(true);
    setWithdrawVisible(false);
    setNotice(null);
    try {
      const result = sessionUid ? await leaveOuting(outing.id) : leaveLocal(outing.id);
      if (result === 'blocked') { setNotice('This outing can no longer be changed.'); return; }
      if (outing.visibility === 'private') navigation.goBack();
    } catch {
      setNotice('Could not update your RSVP. Try again.');
    } finally {
      joiningLock.current = false;
      setJoining(false);
    }
  };

  const pendingRequests = sessionUid
    ? pendingRows.map(row => ({ id: row.user_id, name: row.display_name }))
    : getPendingOutingRequests(outing.id).map(id => getFallbackPerson(id));

  const reviewRequest = async (member: string | number, approve: boolean) => {
    if (reviewLock.current || !isHost || hasStarted) return;
    reviewLock.current = true;
    setNotice(null);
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
      reviewLock.current = false;
      setHostActionBusyId(null);
    }
  };

  const openGroupChat = async () => {
    if (loadingChat || !sessionUid || !outing.groupId) return;
    setLoadingChat(true);
    try {
      const findThread = () => useAppStore.getState().chatGroups.find(group => group.backendGroupId === outing.groupId);
      let thread = findThread();
      if (!thread) {
        await useAppStore.getState().syncChatData({ force: true });
        if (useAppStore.getState().session?.user?.id !== sessionUid || !navigation.isFocused()) return;
        thread = findThread();
      }
      if (thread) navigation.navigate('ChatThread', { groupId: thread.id });
      else setNotice('The outing chat is unavailable. Try again.');
    } catch {
      setNotice('Could not open the outing chat. Try again.');
    } finally {
      setLoadingChat(false);
    }
  };

  const onShare = () => void shareContent('outing', outing.id, outing.title);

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
    if (isHost) {
      navigation.navigate('UserDetails', { userUid: currentUserUid, userId: currentUserId });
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
    const invalidVenue = venueError(location);
    if (invalidVenue) { setNotice(invalidVenue); return; }
    const invalidField = [Validation.outingTitle(title), Validation.outingDate(editDate, editTime), Validation.maxAttendees(max)].find(result => !result.isValid);
    if (invalidField?.error) {
      setNotice(invalidField.error);
      return;
    }
    if (editDate !== outing.date && !validNewOutingDate(new Date(`${editDate}T${editTime}`))) {
      setNotice('Choose a date from tomorrow through six months ahead.');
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

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} bounces={false} showsVerticalScrollIndicator={false}>
        <View style={{ paddingTop: 12, paddingBottom: 28, paddingHorizontal: sp.lg, backgroundColor: t.invBg }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: sp.xxl }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigation.goBack()} style={{ width: 44, height: 44, backgroundColor: t.inv, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
              <BackArrow color={t.invBg} />
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Share outing" onPress={onShare} style={{ minHeight: 44, borderRadius: 22, backgroundColor: t.inv, justifyContent: 'center', paddingHorizontal: 14 }}>
              <Sans size={13} weight="700" color={t.invBg}>Share</Sans>
            </Pressable>
            {isHost && !hasStarted ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Edit outing" onPress={openEdit} style={{ minWidth: 44, height: 44, paddingHorizontal: 12, backgroundColor: t.inv, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
                <Sans size={13} weight="700" color={t.invBg}>Edit</Sans>
              </Pressable>
             ) : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: sp.md, alignItems: 'flex-end' }}>
            <View style={{ width: 70, height: 80, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', borderRadius: 14 }}>
              <Sans size={12} weight="700" color={t.accent} style={{ marginBottom: 2 }}>
                {MONTH_SHORT[start.getMonth()]}
              </Sans>
              <Syne size={28} style={{ color: t.text }}>{start.getDate()}</Syne>
            </View>

            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} />
                <View style={{ backgroundColor: t.inv, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
                  <Sans size={10} weight="700" color={t.invBg}>
                    {outing.visibility === 'private' ? 'Invite only' : outing.joinMode === 'host_review' ? 'Host approval' : 'Open to join'}
                  </Sans>
                </View>
              </View>
              <Syne size={31} style={{ color: t.inv, lineHeight: 36 }}>{outing.title}</Syne>
            </View>
          </View>
        </View>

        <View style={{ margin: sp.lg, marginBottom: 0, gap: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 16, padding: sp.md }}>
          <View style={{ gap: 3 }}>
            <Sans size={12} color={t.textMute}>When</Sans>
            <Sans size={15} weight="600" color={t.text}>
              {start.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}{' at '}
              {start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
            </Sans>
          </View>
          <View style={{ gap: 3 }}>
            <Sans size={12} color={t.textMute}>Location</Sans>
            {outing.location && outing.location !== 'TBD'
              ? <PlaceLink value={outing.location} color={t.text} size={15} />
              : <Sans size={14} color={t.textMute}>Venue to be announced</Sans>}
          </View>
        </View>

        {/* Organizer Section */}
        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>Organizer</Syne>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.surfaceHigh, padding: sp.md, borderRadius: 12, borderWidth: 1, borderColor: t.border }}>
            <OrganizerIdentity key={JSON.stringify([sessionUid, outing.hostUserId, isHost, outing.createdBy])}
              lookupUid={sessionUid && !isHost ? outing.hostUserId : undefined}
              name={isHost ? profile.name || profile.username || outing.host || 'You' : outing.host || 'Member'}
              ownPhoto={isHost ? profile.avatarUrl : undefined} onPress={onOrganizerPress} />
            {!isHost ? (
              <NeoBtn
                small
                invert
                disabled={!outing.hostUserId}
                onPress={() => {
                  if (outing.hostUserId) navigateToChatThread(navigation, outing.hostUserId);
                }}
              >Contact</NeoBtn>
            ) : null}
          </View>
        </View>

        {!!outing.outingDetails?.trim() && <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>Details</Syne>
          <Sans size={14} color={t.textSub} style={{ lineHeight: 22 }}>{outing.outingDetails}</Sans>
        </View>}

        <View style={{ paddingHorizontal: sp.lg, paddingTop: sp.lg, paddingBottom: sp.sm }}>
          <View style={{ flexDirection: 'row', gap: sp.sm }}>
            <View style={{ flex: 1, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: sp.md }}>
              <Sans size={10} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 }}>Attendance</Sans>
              <Syne size={22} style={{ color: t.text }}>{outing.attendees} going</Syne>
            </View>
            <View style={{ flex: 1, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: sp.md }}>
              <Sans size={10} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 }}>Days to outing</Sans>
              <Syne size={22} style={{ color: t.text }}>{daysToOutingLabel(start, new Date(now))}</Syne>
            </View>
          </View>
        </View>

        {isHost && !hasStarted && (outing.joinMode === 'host_review' || pendingRequests.length > 0 || requestsError) ? (
          <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Syne size={15} style={{ color: t.text, marginBottom: sp.md }}>Join requests</Syne>
            {requestsError && <Pressable accessibilityRole="button" onPress={() => setRequestRefresh(i => i + 1)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Sans size={14} weight="700" color={t.accent}>Retry loading requests</Sans>
            </Pressable>}
            {pendingRequests.length === 0 ? (
              <Sans size={13} color={t.textDim}>{loadingRequests ? 'Loading requests…' : requestsError ? 'Could not load requests.' : 'No pending requests.'}</Sans>
            ) : (
              pendingRequests.map((person) => {
                const uid = person.id;
                const busy = hostActionBusyId !== null;
                return (
                  <View key={uid} style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, padding: 12, marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <Syne size={14} style={{ color: t.text }}>{person?.name || `Member ${uid}`}</Syne>
                      <Sans size={12} color={t.textDim}>Pending</Sans>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <NeoBtn small full onPress={() => reviewRequest(uid, true)} disabled={busy || outing.attendees >= outing.max} style={{ flex: 1, borderRadius: 12 }}>Approve</NeoBtn>
                      <NeoBtn small full invert onPress={() => reviewRequest(uid, false)} disabled={busy} style={{ flex: 1, borderRadius: 12 }}>Decline</NeoBtn>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        <View style={{ paddingHorizontal: sp.lg, paddingVertical: sp.md, gap: sp.sm }}>
          {sessionUid && outing.groupId > 0 && (isHost || status === 'confirmed' || status === 'attended') && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open group chat"
              disabled={loadingChat}
              onPress={openGroupChat}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: t.surfaceHigh,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: t.accent,
                padding: sp.md,
                gap: sp.md,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Syne size={15} style={{ color: t.text }}>{loadingChat ? 'Opening chat…' : 'Open Group Chat'}</Syne>
                <Sans size={12} color={t.textSub}>Coordinate plans and message attendees</Sans>
              </View>
              <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: t.invBg }}>
                <Sans size={12} weight="700" color={t.inv}>Chat →</Sans>
              </View>
            </Pressable>
          )}
          {!isHost && (
            <Pressable accessibilityRole="button" onPress={() => setReportVisible(true)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
              <Sans size={12} color={t.textMute}>Report this outing</Sans>
            </Pressable>
          )}
        </View>
      </ScrollView>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderRadius: 8, padding: 12, zIndex: 10, shadowColor: t.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, elevation: 2 }}>
          <Sans size={13} color={t.bg} style={{ textAlign: 'center' }}>{notice}</Sans>
        </View>
      ) : null}

      {!isHost && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: sp.lg, paddingVertical: 10, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg, flexDirection: 'row', alignItems: 'center', gap: sp.md }}>
          {access.canWithdraw && <Pressable accessibilityRole="button" disabled={joining} onPress={() => setWithdrawVisible(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Sans size={13} weight="600" color={t.textSub}>{withdrawLabel}</Sans>
          </Pressable>}
          {access.canJoin ? <NeoBtn small invert disabled={joining} onPress={confirm} style={{ flex: 1, borderRadius: 14, minHeight: 44, elevation: 0, shadowOpacity: 0 }}>
            {joining ? 'Saving…' : access.label}
          </NeoBtn> : <Sans size={15} weight="700" style={{ flex: 1, textAlign: 'right', paddingVertical: 10 }} color={t.text}>{access.label}</Sans>}
        </View>
      )}

      <Modal visible={withdrawVisible} transparent animationType="fade" onRequestClose={() => setWithdrawVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderRadius: 18, padding: sp.lg, gap: 12 }}>
            <Syne size={20} style={{ color: t.text }}>{withdrawLabel}?</Syne>
            <Sans size={14} color={t.textSub}>{outing.title}</Sans>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: sp.md }}>
              <Pressable accessibilityRole="button" onPress={() => setWithdrawVisible(false)} style={{ padding: 12 }}><Sans color={t.text}>Cancel</Sans></Pressable>
              <NeoBtn small invert onPress={withdraw} style={{ borderRadius: 12 }}>{withdrawLabel}</NeoBtn>
            </View>
          </View>
        </View>
      </Modal>

      {/* Report Modal */}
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
          <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%' }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Syne size={20} style={{ color: t.text }}>Edit outing</Syne>
                <Sans size={12} color={t.textMute}>Update the details people rely on.</Sans>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close edit outing" onPress={() => setEditVisible(false)} style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}><Sans size={13} weight="700" color={t.textSub}>Close</Sans></Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: sp.lg, gap: sp.md, paddingBottom: sp.xxl }}>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Title</Sans>
                <TextInput accessibilityLabel="Outing title" value={editTitle} onChangeText={setEditTitle} placeholder="Title" placeholderTextColor={t.textDim} style={{ borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, backgroundColor: t.surface, fontFamily: 'Syne_0', fontSize: 16 }} />
              </View>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Date and time</Sans>
                <OutingCalendar date={editSchedule} onChange={setEditSchedule} />
              </View>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Location</Sans>
              <OutingVenueInput value={editLocation} onChange={setEditLocation} />
              </View>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Details</Sans>
                <TextInput accessibilityLabel="Outing details" value={editDetails} onChangeText={setEditDetails} multiline placeholder="What should people know?" placeholderTextColor={t.textDim} style={{ borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, backgroundColor: t.surface, minHeight: 96, textAlignVertical: 'top' }} />
              </View>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Total capacity</Sans>
                <TextInput accessibilityLabel="Outing capacity" value={editMax} onChangeText={setEditMax} keyboardType="number-pad" placeholder="Capacity" placeholderTextColor={t.textDim} style={{ borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, backgroundColor: t.surface }} />
              </View>

              <View style={{ marginTop: 6 }}>
                <Sans size={11} color={t.textDim} style={{ marginBottom: 8 }}>Visibility</Sans>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <NeoBtn small invert={editVisibility !== 'public'} onPress={() => setEditVisibility('public')} style={{ flex: 1 }}>Public</NeoBtn>
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled: outing.visibility !== 'private', selected: editVisibility === 'private' }} disabled={outing.visibility !== 'private'} onPress={() => setEditVisibility('private')} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: t.surfaceHigh }}>
                    <Sans size={13} weight="700" color={outing.visibility === 'private' ? t.text : t.textMute}>Private</Sans>
                    {outing.visibility !== 'private' && <Sans size={11} color={t.textMute}>Premium · Coming soon</Sans>}
                  </Pressable>
                </View>
              </View>

              {editVisibility === 'public' && <View style={{ marginTop: 6 }}>
                <Sans size={11} color={t.textDim} style={{ marginBottom: 8 }}>Join policy</Sans>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <NeoBtn small invert={editJoinMode !== 'instant'} onPress={() => setEditJoinMode('instant')} style={{ flex: 1 }}>Instant</NeoBtn>
                  <NeoBtn small invert={editJoinMode !== 'host_review'} onPress={() => setEditJoinMode('host_review')} style={{ flex: 1 }}>Host approval</NeoBtn>
                </View>
              </View>}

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
