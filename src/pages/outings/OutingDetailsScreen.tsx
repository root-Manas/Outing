import { useOutingSocialProof } from '../../features/outings/useOutingSocialProof.ts';
import { PlaceLink } from '../../components/PlaceLink.tsx';
import { MapPreviewCard } from '../../components/MapPreviewCard.tsx';
import { OutingCalendar } from '../../components/outings/OutingCalendar.tsx';
import { computeJoinClosesAt, JoinCutoffPicker, resolveCutoffState, type CutoffState } from '../../components/outings/JoinCutoffPicker.tsx';
import { useOutingViewInterest } from '../../features/outings/useOutingViewInterest.ts';
import { OutingVenueInput } from '../../components/outings/OutingVenueInput.tsx';
import { outingVenue, savedVenue, venueCoordinates, venueError } from '../../features/outings/outingVenue.ts';
import { localOutingSchedule, outingStart, validNewOutingDate } from '../../features/outings/outingSchedule.ts';
import { shareContent } from '../../features/people/shareContent.ts';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, Modal, TextInput, Image } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { uploadMedia } from '../../features/media/uploadService.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { RelatedPlaceOutings } from '../../components/outings/RelatedPlaceOutings.tsx';
import { OutingRoster } from '../../components/outings/OutingRoster.tsx';
import { Header } from '../../components/Header.tsx';
import { BackArrow } from '../../components/BackArrow.tsx';
import { navigateToChatThread } from '../../app/routeHelpers.ts';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { sp } from '../../theme/tokens.ts';
import { MONTH_SHORT } from '../../lib/catalog.ts';
import { Validation } from '../../lib/validation.ts';
import { useIsFocused } from '@react-navigation/native';
import { outingAccess } from '../../features/outings/outingAccess.ts';
import { leaveOuting, useOutingInvitations, joinOrRsvpOuting, getOutingRequests, reviewOutingRequest } from '../../features/outings/outingAttendance.ts';
import { checkInSelf, isCheckInWindowOpen, isOutingFinished } from '../../features/outings/outingCheckIn.ts';
import { readHomeLocationFix } from '../../features/outings/locationService.ts';
import { useOutingClock } from '../../features/outings/useOutingClock.ts';
import { useOutingOccupancy } from '../../features/outings/useOutingOccupancy.ts';
import { useTransientNotice } from '../../hooks/useTransientNotice';
import { editOuting, setOutingCover, setOutingScheduleOptions } from '../../features/outings/outingLifecycle';
import { fetchPublicProfile } from '../../features/people/profileService';
import { initials as toInitials } from '../../lib/format';
import { rememberOutingCover, useAppStore, type Outing } from '../../store/appStore.ts';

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
        const profile = await fetchPublicProfile(lookupUid);
        if (active && profile) setOrganizer({ name: profile.name, photo: profile.avatarUrl });
      } catch {  }
    })();
    return () => { active = false; };
  }, [lookupUid]);
  const displayName = organizer?.name || name;
  const photo = ownPhoto || organizer?.photo;
  const initials = toInitials(displayName);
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
  const getPendingOutingRequests = useAppStore((s) => s.getPendingOutingRequests);
  const approveOutingRequest = useAppStore((s) => s.approveOutingRequest);
  const declineOutingRequest = useAppStore((s) => s.declineOutingRequest);
  const updateOuting = useAppStore((s) => s.updateOuting);

  const [withdrawVisible, setWithdrawVisible] = useState(false);
  const [leaveReason, setLeaveReason] = useState('');
  const [messageHost, setMessageHost] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [joining, setJoining] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const joiningLock = React.useRef(false);
  const [notice, setNotice] = useTransientNotice(2600);
  const reviewLock = React.useRef(false);
  const [requestRefresh, setRequestRefresh] = useState(0);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [hostActionBusyId, setHostActionBusyId] = useState<string | number | null>(null);

  const [editVisible, setEditVisible] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [rosterOpenSignal] = useState(0);
  const scrollRef = React.useRef<ScrollView>(null);
  const rosterY = React.useRef(0);
  const [editTitle, setEditTitle] = useState('');
  const [editCover, setEditCover] = useState<{ uri: string; fileName?: string; mimeType?: string } | null>(null);
  const [editCoverRemoved, setEditCoverRemoved] = useState(false);
  const [editSchedule, setEditSchedule] = useState(() => new Date());
  const [editEndSchedule, setEditEndSchedule] = useState(() => new Date());
  const [editCutoff, setEditCutoff] = useState<CutoffState>({ key: 'start', customAmount: '12', customUnit: 'hours' });
  const [editLocation, setEditLocation] = useState('');
  const [editDetails, setEditDetails] = useState('');
  const [editMax, setEditMax] = useState('10');
  const [editVisibility, setEditVisibility] = useState<'public' | 'private'>('public');
  const [editJoinMode, setEditJoinMode] = useState<'instant' | 'host_review'>('instant');

  const access = outing && outingAccess(outing, { userId: currentUserId, uid: sessionUid ?? currentUserUid, status,
    invited: invitations.has(outing.id), now });
  const isHost = access?.kind === 'host';
  const hasStarted = outing ? !(outingStart(outing).getTime() > now) : true;
  const checkInOpen = outing ? isCheckInWindowOpen(outing, now) : false;
  const outingFinished = outing ? isOutingFinished(outing, now) : false;
  const canViewAttendees = !!sessionUid && !!outing && (
    isHost
    || (outing.visibility === 'public' && outing.joinMode === 'instant')
    || status === 'confirmed'
    || status === 'attended'
  );
  const joiningClosed = !!(outing?.joinClosesAt && new Date(outing.joinClosesAt).getTime() <= now);
  const [pendingRows, setPendingRows] = useState<{user_id: string; display_name: string}[]>([]);
  const [requestsError, setRequestsError] = useState(false);
  const focused = useIsFocused();
  const [laidOut, setLaidOut] = useState(false);
  useOutingSocialProof(sessionUid, focused && outing && access?.kind !== 'private' ? [outing.id] : []);
  useOutingViewInterest(sessionUid, outing?.id, outing?.activity,
    focused && !!access && access.kind !== 'private' && !isHost && !hasStarted && !editVisible && !withdrawVisible);
  useEffect(() => {
    if (!focused) return;
    let active = true;
    setPendingRows([]);
    setRequestsError(false);
    setLoadingRequests(!!sessionUid && isHost && !!outingId && !hasStarted);
    if (sessionUid && isHost && outingId && !hasStarted) {
      void (async () => {
        try {
          const rows = await getOutingRequests(outingId);
          if (active) setPendingRows(rows);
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


  const openEdit = () => {
    if (!outing) return;
    setEditTitle(outing.title);
    setEditCover(null);
    setEditCoverRemoved(false);
    const startDate = outingStart(outing);
    setEditSchedule(startDate);
    setEditEndSchedule(outing.endTime ? new Date(outing.endTime) : new Date(startDate.getTime() + 2 * 3600_000));
    setEditCutoff(resolveCutoffState(startDate, outing.joinClosesAt));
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

  const start = outingStart(outing);
  const { date: editDate, time: editTime } = localOutingSchedule(editSchedule.toISOString());
  const withdrawLabel = access.kind === 'joined' ? 'Leave outing' : access.kind === 'pending' ? 'Withdraw request' : 'Decline invitation';

  const handleSelfCheckIn = async () => {
    if (!outing || checkingIn) return;
    setCheckingIn(true);
    try {
      const loc = await readHomeLocationFix().catch(() => null);
      const point = loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude)
        ? { latitude: loc.latitude, longitude: loc.longitude }
        : null;
      const res = await checkInSelf(outing.id, point);
      if (res.status === 'attended') {
        setNotice(`Checked in! +${res.xp || 35} XP earned.`);
      } else if (res.status === 'already') {
        setNotice('You are already checked in.');
      } else if (res.status === 'needs_host') {
        setNotice('Location too far or GPS off. Ask the host or a mod to check you in.');
      } else if (res.status === 'too_early') {
        setNotice('Check-in opens 30 minutes before the outing starts.');
      } else if (res.status === 'closed') {
        setNotice('Check-in window has closed.');
      } else {
        setNotice('Check-in unavailable.');
      }
    } catch {
      setNotice('Could not check in. Please try again.');
    } finally {
      setCheckingIn(false);
    }
  };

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
      result = await joinOrRsvpOuting(outing.id, { uid: sessionUid, userId: currentUserId, invited: access.kind === 'invited' });
    } catch {
      setNotice('Could not save your RSVP. Please try again.');
      return;
    } finally { joiningLock.current = false; setJoining(false); }

    if (result === 'full') setNotice('This outing is currently full.');
    if (result === 'blocked') setNotice('This outing is no longer available to join.');
  };

  const withdraw = async () => {
    if (joiningLock.current || !access.canWithdraw || (access.kind === 'joined' && !leaveReason.trim())) return;
    joiningLock.current = true;
    setJoining(true);
    setLeaveError('');
    setNotice(null);
    try {
      const result = sessionUid ? await leaveOuting(outing.id, access.kind === 'joined' ? leaveReason : undefined) : leaveLocal(outing.id);
      if (sessionUid && useAppStore.getState().session?.user.id !== sessionUid) return;
      if (result === 'blocked') { setLeaveError('This outing can no longer be changed.'); return; }
      setWithdrawVisible(false);
      if (messageHost && outing.hostUserId && result === 'left') {
        navigateToChatThread(navigation, outing.hostUserId, 'I left ' + outing.title + '. ' + leaveReason.trim());
        return;
      }
      if (outing.visibility === 'private') navigation.goBack();
    } catch {
      setLeaveError('Could not update your RSVP. Try again.');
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
        result = await reviewOutingRequest(outing.id, member, approve);
        if (result === 'confirmed' || result === 'declined' || result === 'not_pending') {
          setPendingRows(rows => rows.filter(row => row.user_id !== member));
        }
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
    const location = savedVenue(editLocation);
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
    const editJoinClosesAt = computeJoinClosesAt(editSchedule, editCutoff);
    if (editEndSchedule < editSchedule) {
      setNotice('End date and time must be on or after the start.');
      return;
    }
    if (!editJoinClosesAt || editJoinClosesAt.getTime() <= Date.now()) {
      setNotice('Join cutoff is already in the past. Choose a shorter window.');
      return;
    }
    if (!Number.isInteger(max) || max < outing.attendees) {
      setNotice('Capacity must be a whole number and cover all attendees.');
      return;
    }
    setEditBusy(true);
    try {
      let nextCoverUrl: string | undefined = editCoverRemoved ? undefined : outing.coverUrl;
      if (editCover?.uri) {
        const uploaded = await uploadMedia(editCover.uri, undefined, 'posts', {
          fileName: editCover.fileName,
          mimeType: editCover.mimeType,
          userId: sessionUid,
        });
        nextCoverUrl = uploaded.success && uploaded.url ? uploaded.url : editCover.uri;
        rememberOutingCover(outing.id, nextCoverUrl);
        if (sessionUid && uploaded.success && uploaded.url) {
          await setOutingCover(outing.id, uploaded.url).catch(() => undefined);
        }
      } else if (editCoverRemoved && sessionUid) {
        await setOutingCover(outing.id, '').catch(() => undefined);
      }
      if (sessionUid) {
        await editOuting({
          outing_id: outing.id, title, start_time: editSchedule,
          location, details, private: editVisibility === 'private',
          join_mode: editJoinMode, capacity: max,
        });
        await setOutingScheduleOptions(outing.id, editEndSchedule, editJoinClosesAt).catch(() => undefined);
        useAppStore.setState((state) => ({
          outings: state.outings.map((item) =>
            item.id === outing.id
              ? { ...item, coverUrl: nextCoverUrl, endTime: editEndSchedule.toISOString(), joinClosesAt: editJoinClosesAt.toISOString() }
              : item,
          ),
        }));
        await useAppStore.getState().syncBackendData({ force: true }).catch(() => undefined);
      } else {
        const result = await updateOuting(outing.id, { title, activity: outing.activity, date: editDate, startTime: editSchedule.toISOString(),
          endTime: editEndSchedule.toISOString(), joinClosesAt: editJoinClosesAt.toISOString(),
          time: editTime, location, outingDetails: details, visibility: editVisibility, joinMode: editJoinMode, max });
        if (result.error) throw new Error(result.error);
        useAppStore.setState((state) => ({
          outings: state.outings.map((item) =>
            item.id === outing.id ? { ...item, coverUrl: nextCoverUrl } : item,
          ),
        }));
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
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: sp.lg, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: t.borderHi, backgroundColor: t.bg }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigation.goBack()} style={{ width: 38, height: 38, backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
          <BackArrow color={t.text} />
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {!isHost && <Pressable accessibilityRole="button" accessibilityLabel="Report outing" onPress={() =>
            navigation.navigate('Report', { kind: 'outing', target: String(outing.id), label: outing.title })}
            style={{ minHeight: 38, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface }}><Sans size={12} weight="700" color={t.text}>Report</Sans></Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="Share outing" onPress={onShare} style={{ minHeight: 38, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface, justifyContent: 'center', paddingHorizontal: 12 }}>
            <Sans size={12} weight="700" color={t.text}>Share</Sans>
          </Pressable>
          {isHost && !hasStarted ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Edit outing" onPress={openEdit} style={{ minWidth: 38, height: 38, paddingHorizontal: 12, backgroundColor: t.invBg, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, alignItems: 'center', justifyContent: 'center' }}>
              <Sans size={12} weight="700" color={t.inv}>Edit</Sans>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView ref={scrollRef} onLayout={() => setLaidOut(true)} contentContainerStyle={{ paddingBottom: 110 }} bounces={false} showsVerticalScrollIndicator={false}>
        <View style={{ margin: sp.lg, marginBottom: 0, backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 5, borderColor: t.borderHi, borderRadius: 16, overflow: 'hidden' }}>
          {!!outing.coverUrl && (
            <View style={{ height: 190, backgroundColor: t.surfaceHigh, borderBottomWidth: 2, borderBottomColor: t.borderHi }}>
              <Image source={{ uri: outing.coverUrl }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
            </View>
          )}
          <View style={{ padding: sp.md, flexDirection: 'row', gap: sp.md, alignItems: 'center' }}>
            <View style={{ width: 64, height: 72, backgroundColor: t.invBg, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 2, borderColor: t.borderHi }}>
              <Sans size={11} weight="700" color={t.inv} style={{ marginBottom: 1 }}>
                {MONTH_SHORT[start.getMonth()].toUpperCase()}
              </Sans>
              <Syne size={26} style={{ color: t.inv }}>{start.getDate()}</Syne>
            </View>

            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ alignSelf: 'flex-start', backgroundColor: t.surface, borderWidth: 2, borderColor: t.borderHi, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                <Sans size={10} weight="700" color={t.text}>
                  {outing.visibility === 'private' ? 'Invite only' : outing.joinMode === 'host_review' ? 'Host approval' : 'Open to join'}
                </Sans>
              </View>
              <Syne size={22} style={{ color: t.text, lineHeight: 26 }}>{outing.title}</Syne>
            </View>
          </View>
        </View>

        <View style={{ margin: sp.md, marginBottom: 0, gap: 12, backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, borderRadius: 14, padding: sp.md }}>
          <View style={{ gap: 3 }}>
            <Sans size={11} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>When</Sans>
            <Sans size={15} weight="600" color={t.text}>
              {start.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}{' at '}
              {start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              {outing.endTime ? (() => {
                const end = new Date(outing.endTime);
                const sameDay = end.toDateString() === start.toDateString();
                return sameDay
                  ? ` – ${end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
                  : ` – ${end.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} at ${end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
              })() : ''}
            </Sans>
            {outing.joinClosesAt ? (
              <Sans size={12} color={joiningClosed ? t.danger : t.textMute}>
                {joiningClosed
                  ? 'Joining closed'
                  : `Joining closes ${new Date(outing.joinClosesAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at ${new Date(outing.joinClosesAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`}
              </Sans>
            ) : null}
          </View>
          <View style={{ gap: 8 }}>
            <Sans size={11} weight="700" color={t.textMute} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>Location</Sans>
            {outing.location && outing.location !== 'TBD' ? (() => {
              const coords = venueCoordinates(outing.location) ?? outing.venuePoint;
              return (
                <View style={{ borderRadius: 12, borderWidth: 2, borderColor: t.borderHi, overflow: 'hidden', backgroundColor: t.surface }}>
                  <View style={{ padding: 12 }}>
                    <PlaceLink value={outing.location} color={t.text} size={15} />
                  </View>
                  {coords ? (
                    <View style={{ borderTopWidth: 2, borderTopColor: t.borderHi }}>
                      <MapPreviewCard
                        embedded
                        latitude={coords.latitude}
                        longitude={coords.longitude}
                        label={outingVenue(outing.location).label}
                        mapsQuery={outing.location}
                        height={145}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })() : <Sans size={14} color={t.textMute}>Venue to be announced</Sans>}
          </View>
        </View>

        <View style={{ paddingHorizontal: sp.md, paddingTop: sp.md, paddingBottom: sp.sm, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={15} style={{ color: t.text, marginBottom: sp.xs }}>Organizer</Syne>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.surface, padding: 12, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi }}>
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
                  if (outing.hostUserId) navigateToChatThread(navigation, outing.hostUserId, undefined, outing.host);
                }}
              >Contact</NeoBtn>
            ) : null}
          </View>
        </View>

        {!!outing.outingDetails?.trim() && <View style={{ paddingHorizontal: sp.md, paddingVertical: sp.sm, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={15} style={{ color: t.text, marginBottom: 4 }}>Details</Syne>
          <Sans size={14} color={t.textSub} style={{ lineHeight: 21 }}>{outing.outingDetails}</Sans>
        </View>}

        {!isHost && status === 'confirmed' && checkInOpen && (
          <View style={{ marginHorizontal: sp.md, marginTop: sp.sm, padding: 12, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, backgroundColor: t.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Syne size={15} style={{ color: t.text }}>Arrived at the outing?</Syne>
              <Sans size={12} color={t.textMute}>Self check-in unlocks +35 XP</Sans>
            </View>
            <NeoBtn small invert disabled={checkingIn} onPress={() => { void handleSelfCheckIn(); }}>
              {checkingIn ? 'Checking…' : "I'm Here ✓"}
            </NeoBtn>
          </View>
        )}

        {status === 'attended' && (
          <View style={{ marginHorizontal: sp.md, marginTop: sp.sm, padding: 12, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, backgroundColor: t.surfaceHigh, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Syne size={14} style={{ color: t.text }}>Checked in ✓</Syne>
              <Sans size={12} color={t.textMute}>
                {outingFinished ? 'Share a verified recap for +20 XP' : 'Verified attendance (+35 XP)'}
              </Sans>
            </View>
            {outingFinished && (
              <NeoBtn small invert onPress={() => navigation.navigate('Main', { screen: 'FeedTab', params: { recapOutingId: outing.id } })}>
                Recap →
              </NeoBtn>
            )}
          </View>
        )}

        {canViewAttendees && (
          <View onLayout={(e) => { rosterY.current = e.nativeEvent.layout.y; }}>
            <OutingRoster
              key={sessionUid + ':' + outing.id}
              owner={sessionUid!}
              outing={outing.id}
              defaultOpen={canViewAttendees}
              openSignal={rosterOpenSignal}
              openProfile={uid => navigation.navigate('UserDetails', { userUid: uid })}
            />
          </View>
        )}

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

        </View>
        {laidOut && focused && sessionUid && !!venueCoordinates(outing.location) &&
          <RelatedPlaceOutings key={JSON.stringify([sessionUid, outing.id, outing.location, access?.kind])} outingId={outing.id}
            onOpen={id => navigation.push('SharedItem', { kind: 'outing', id })} />}
      </ScrollView>

      {notice ? (
        <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderRadius: 8, padding: 12, zIndex: 10, shadowColor: t.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, elevation: 2 }}>
          <Sans size={13} color={t.bg} style={{ textAlign: 'center' }}>{notice}</Sans>
        </View>
      ) : null}

      {!isHost && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: sp.lg, paddingVertical: 10, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg, flexDirection: 'row', alignItems: 'center', gap: sp.md }}>
          {access.canWithdraw && <NeoBtn small invert={!access.canJoin} disabled={joining} onPress={() => {
            setLeaveReason(''); setMessageHost(false); setLeaveError(''); setWithdrawVisible(true);
          }} style={{ flex: 1, borderRadius: 14, minHeight: 44, elevation: 0, shadowOpacity: 0 }}>{withdrawLabel}</NeoBtn>}
          {access.canJoin && !joiningClosed ? <NeoBtn small invert disabled={joining} onPress={confirm} style={{ flex: 1, borderRadius: 14, minHeight: 44, elevation: 0, shadowOpacity: 0 }}>
            {joining ? 'Saving…' : access.label}
          </NeoBtn> : !access.canWithdraw && <Sans size={15} weight="700" style={{ flex: 1, textAlign: 'right', paddingVertical: 10 }} color={joiningClosed ? t.danger : t.text}>{joiningClosed ? 'Joining closed' : access.label}</Sans>}
        </View>
      )}

      <Modal visible={withdrawVisible} transparent animationType="none" onRequestClose={() => { if (!joiningLock.current) setWithdrawVisible(false); }}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderRadius: 18, padding: sp.lg, gap: 12 }}>
            <Syne size={20} style={{ color: t.text }}>{withdrawLabel}?</Syne>
            <Sans size={14} color={t.textSub}>{outing.title}</Sans>
            {access.kind === 'joined' && <>
              <Sans size={13} weight="700" color={t.text}>Reason for leaving</Sans>
              <TextInput accessibilityLabel="Reason for leaving" value={leaveReason} onChangeText={setLeaveReason}
                maxLength={500} editable={!joining} multiline placeholder="What changed?" placeholderTextColor={t.textDim}
                style={{ minHeight: 72, color: t.text, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 12 }} />
              {!!outing.hostUserId && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: messageHost }}
                disabled={joining} onPress={() => setMessageHost(!messageHost)}
                style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Sans color={t.accent}>{messageHost ? '☑' : '☐'}</Sans><Sans color={t.text}>Message the host after leaving</Sans>
              </Pressable>}
            </>}
            {!!leaveError && <Sans color={t.danger}>{leaveError}</Sans>}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: sp.md }}>
              <Pressable accessibilityRole="button" disabled={joining} onPress={() => setWithdrawVisible(false)} style={{ padding: 12 }}><Sans color={t.text}>Cancel</Sans></Pressable>
              <NeoBtn small invert disabled={joining || (access.kind === 'joined' && !leaveReason.trim())} onPress={withdraw} style={{ borderRadius: 12 }}>{withdrawLabel}</NeoBtn>
            </View>
          </View>
        </View>
      </Modal>



      <Modal visible={isHost && editVisible} transparent animationType="none" onRequestClose={() => setEditVisible(false)}>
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
                <TextInput accessibilityLabel="Outing title" value={editTitle} onChangeText={setEditTitle} placeholder="Title" placeholderTextColor={t.textDim} style={{ borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, padding: 14, color: t.text, backgroundColor: t.surface, fontFamily: 'Syne_0', fontSize: 16 }} />
              </View>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Cover image</Sans>
                {(editCover?.uri || (!editCoverRemoved && outing.coverUrl)) ? (
                  <View style={{ gap: 8 }}>
                    <View style={{ borderRadius: 12, borderWidth: 2, borderColor: t.borderHi, overflow: 'hidden', height: 144, backgroundColor: t.surface }}>
                      <Image source={{ uri: editCover?.uri || outing.coverUrl }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Pressable accessibilityRole="button" onPress={() => {
                        void launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.8, maxWidth: 1600, maxHeight: 1600 }).then(res => {
                          const asset = res.assets?.[0];
                          if (asset?.uri) { setEditCover({ uri: asset.uri, fileName: asset.fileName, mimeType: asset.type }); setEditCoverRemoved(false); }
                        }).catch(() => undefined);
                      }} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface }}>
                        <Sans size={12} weight="700" color={t.text}>Change cover</Sans>
                      </Pressable>
                      <Pressable accessibilityRole="button" onPress={() => { setEditCover(null); setEditCoverRemoved(true); }}
                        style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface }}>
                        <Sans size={12} weight="700" color={t.danger}>Remove</Sans>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable accessibilityRole="button" onPress={() => {
                    void launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.8, maxWidth: 1600, maxHeight: 1600 }).then(res => {
                      const asset = res.assets?.[0];
                      if (asset?.uri) { setEditCover({ uri: asset.uri, fileName: asset.fileName, mimeType: asset.type }); setEditCoverRemoved(false); }
                    }).catch(() => undefined);
                  }} style={{ padding: 14, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, backgroundColor: t.surface, alignItems: 'center' }}>
                    <Sans size={13} weight="700" color={t.text}>+ Add cover image</Sans>
                  </Pressable>
                )}
              </View>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Date and time range</Sans>
                <OutingCalendar
                  rangeMode
                  date={editSchedule}
                  endDate={editEndSchedule}
                  onRangeChange={(startVal, endVal) => {
                    setEditSchedule(startVal);
                    setEditEndSchedule(endVal);
                  }}
                />
              </View>
              <View style={{ gap: 7 }}>
                <Sans size={12} weight="700" color={t.textSub}>Close joining by</Sans>
                <JoinCutoffPicker start={editSchedule} value={editCutoff} onChange={setEditCutoff} />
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
