import { OutingVenueInput } from '../../components/outings/OutingVenueInput.tsx';
import { savedVenue, venueError } from '../../features/outings/outingVenue.ts';
import React, { useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { BackHandler, Image, Keyboard, View, ScrollView, Text, TextInput, Pressable } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { OutingCalendar } from '../../components/outings/OutingCalendar.tsx';
import { computeJoinClosesAt, JoinCutoffPicker, type CutoffState } from '../../components/outings/JoinCutoffPicker.tsx';
import { Header } from '../../components/Header.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { resolveActivityIds, useActivityCatalog } from '../../features/activities/activityService.ts';
import { ActivityBubblePicker } from '../../components/ActivityBubblePicker.tsx';
import { CustomPrompt } from '../../components/CustomPrompt.tsx';
import { uploadMedia } from '../../features/media/uploadService.ts';
import { rememberOutingCover, useAppStore } from '../../store/appStore.ts';
import { OutingInvitePeople, type InviteChoice } from '../../components/outings/OutingInvitePeople.tsx';
import { outingScheduleWindow, validNewOutingDate } from '../../features/outings/outingSchedule.ts';
import { createOuting, setOutingCover, setOutingScheduleOptions } from '../../features/outings/outingLifecycle';
import { Validation } from '../../lib/validation.ts';
import { moderateContent } from '../../features/moderation/contentModeration.ts';

type AccessType = 'public_open' | 'public_review';
type Step = 'create' | 'access';
const steps: { key: Step; label: string }[] = [
  { key: 'create', label: 'Create' },
  { key: 'access', label: 'Access' },
];

function pad(n: number) { return String(n).padStart(2, '0'); }
function fmtDate(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function fmtTime(d: Date) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function Label({ children, t }: { children: string; t: any }) {
  return <Sans size={11} weight="700" color={t.textSub} style={{ marginBottom: 8, letterSpacing: 1.2, textTransform: 'uppercase' }}>{children}</Sans>;
}

export function CreateOutingScreen({ navigation }: any) {
  const activityCatalog = useActivityCatalog();
  const { t } = useTheme();
  const groups = useAppStore(s => s.groups);
  const groupMembers = useAppStore(s => s.groupMembers);
  const currentUserId = useAppStore(s => s.currentUserId);
  const currentUserUid = useAppStore(s => s.session?.user?.id);
  const createLocalOuting = useAppStore(s => s.createOuting);
  const syncBackendData = useAppStore(s => s.syncBackendData);
  const myGroups = groups.filter(g => groupMembers[g.id]?.includes(currentUserId));
  const [invitesOpen, setInvitesOpen] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const [step, setStep] = useState<Step>('create');
  const [form, setForm] = useState({ title: '', activity: 'coffee', groupName: '', location: '', outingDetails: '', capacity: '20' });
  const [coverPhoto, setCoverPhoto] = useState<{ uri: string; fileName?: string; mimeType?: string } | null>(null);
  const [dateTime, setDateTime] = useState(() => { const { min } = outingScheduleWindow(); min.setHours(9); return min; });
  const [endDateTime, setEndDateTime] = useState(() => { const { min } = outingScheduleWindow(); min.setHours(11); return min; });
  const [cutoff, setCutoff] = useState<CutoffState>({ key: 'start', customAmount: '12', customUnit: 'hours' });
  const [activityPickerVisible, setActivityPickerVisible] = useState(false);
  const [access, setAccess] = useState<AccessType>('public_open');
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [inviteDraft, setInviteDraft] = useState<{owner?: string; people: InviteChoice[]}>({people:[]});
  const invitedPeople = inviteDraft.owner === currentUserUid ? inviteDraft.people : [];
  const invitedUsers = invitedPeople.map(person => person.id);
  const [prompt, setPrompt] = useState({ visible: false, title: '', message: '' });

  const toggleGroup = (id: number) => setSelectedGroupIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleUser = (person: InviteChoice) => setInviteDraft(previous => {
    const people = previous.owner === currentUserUid ? previous.people : [];
    return {owner: currentUserUid, people: people.some(p => p.id === person.id)
      ? people.filter(p => p.id !== person.id) : [...people, person]};
  });
  const [publishing, setPublishing] = useState(false);
  const publishLock = React.useRef(false);
  const [requestId] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const hasInvites = invitedUsers.length > 0 || selectedGroupIds.length > 0;
  const validCapacity = Number(form.capacity);
  const showInviteBlock = access === 'public_review';


  const joinClosesAt = computeJoinClosesAt(dateTime, cutoff);

  const validateStep = (current = step): string | null => {
    if (current === 'create') {
      const vTitle = Validation.outingTitle(form.title);
      if (!vTitle.isValid) return vTitle.error;
      if (!form.activity) return 'Choose an activity.';
      const invalidVenue = venueError(form.location);
      if (invalidVenue) return invalidVenue;
      const vDate = Validation.outingDate(fmtDate(dateTime), fmtTime(dateTime));
      if (!vDate.isValid) return vDate.error;
      if (!validNewOutingDate(dateTime)) return 'Choose a date from tomorrow through six months ahead.';
      if (endDateTime < dateTime) return 'End date and time must be on or after the start.';
      if (!joinClosesAt || joinClosesAt.getTime() <= Date.now()) {
        return 'Join cutoff is already in the past. Choose a shorter window.';
      }
    }
    if (current === 'access') {
      const vCap = Validation.maxAttendees(validCapacity);
      if (!vCap.isValid) return vCap.error;
    }
    return null;
  };

  const changeStep = (key: Step) => {
    if (publishLock.current) return;
    Keyboard.dismiss();
    setShowErrors(false);
    setStep(key);
  };

  const next = () => {
    const err = validateStep();
    if (err) { setShowErrors(true); return; }
    if (step === 'access') { void submit(); return; }
    changeStep('access');
  };

  const back = () => {
    if (step === 'access') changeStep('create');
    else navigation.goBack();
  };

  useFocusEffect(React.useCallback(() => {
    if (step !== 'access') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!publishLock.current) { setShowErrors(false); setStep('create'); }
      return true;
    });
    return () => listener.remove();
  }, [step]));

  const submit = async () => {
    if (publishLock.current) return;
    for (const item of steps) {
      const error = validateStep(item.key);
      if (error) {
        changeStep(item.key);
        setShowErrors(true);
        return;
      }
    }
    publishLock.current = true;
    setPublishing(true);
    try {
      const textMod = await moderateContent({ text: `${form.title.trim()} ${form.outingDetails.trim()}` });
      if (!textMod.allowed) {
        setPrompt({ visible: true, title: 'Outing blocked', message: textMod.reason || 'This text violates community guidelines.' });
        return;
      }
      if (__DEV__ && !currentUserUid) {
        const groupInvitees = (showInviteBlock ? selectedGroupIds : []).flatMap(id => groupMembers[id] || []);
        const { outingId } = createLocalOuting({
          title: form.title.trim(), activity: form.activity, date: fmtDate(dateTime), time: fmtTime(dateTime),
          startTime: dateTime.toISOString(),
          endTime: endDateTime.toISOString(),
          joinClosesAt: joinClosesAt?.toISOString(),
          location: savedVenue(form.location), outingDetails: form.outingDetails.trim(), max: validCapacity,
          visibility: 'public', joinMode: access === 'public_open' ? 'instant' : 'host_review',
          newGroupName: form.groupName.trim() || `${form.title.trim()} Crew`,
          invitedUserIds: [...new Set(groupInvitees.filter(id => id !== currentUserId))],
        });
        navigation.replace('OutingDetails', { outingId });
        return;
      }
      const [activity] = await resolveActivityIds(currentUserUid, [form.activity]);
      const outingId = await createOuting({
        request_id: requestId,
        title: form.title.trim(),
        activity,
        group_name: form.groupName.trim() || `${form.title.trim()} Crew`,
        location: savedVenue(form.location),
        details: form.outingDetails.trim(),
        start_time: dateTime,
        capacity: validCapacity,
        join_mode: access === 'public_open' ? 'instant' : 'host_review',
        invited_user_ids: showInviteBlock ? invitedUsers : [],
        invited_group_ids: showInviteBlock ? selectedGroupIds : [],
      });
      await setOutingScheduleOptions(outingId, endDateTime, joinClosesAt).catch(() => undefined);
      let uploadedCoverUrl: string | undefined;
      if (coverPhoto?.uri) {
        const uploaded = await uploadMedia(coverPhoto.uri, undefined, 'posts', {
          fileName: coverPhoto.fileName,
          mimeType: coverPhoto.mimeType,
          userId: currentUserUid,
        });
        let resolvedCover = uploaded.success && uploaded.url ? uploaded.url : coverPhoto.uri;
        if (uploaded.success && uploaded.url) {
          const imgMod = await moderateContent({ imageUrl: uploaded.url });
          if (!imgMod.allowed) {
            setPrompt({ visible: true, title: 'Cover image blocked', message: imgMod.reason || 'Explicit cover images are not allowed.' });
            resolvedCover = '';
          }
        }
        uploadedCoverUrl = resolvedCover || undefined;
        rememberOutingCover(outingId, resolvedCover);
        if (uploaded.success && uploaded.url) {
          await setOutingCover(outingId, uploaded.url).catch(() => undefined);
        }
        useAppStore.setState((state) => ({
          outings: state.outings.map((item) =>
            item.id === outingId ? { ...item, coverUrl: resolvedCover } : item,
          ),
        }));
      }
      void syncBackendData({ force: true }).catch(() => undefined);
      navigation.replace('SharedItem', { kind: 'outing', id: outingId, coverUrl: uploadedCoverUrl });
    } catch (error) {
      const message = (error as { message?: string })?.message || 'Please try again.';
      setPrompt({ visible: true, title: 'Could not publish outing', message });
    } finally {
      publishLock.current = false;
      setPublishing(false);
    }
  };

  const formError = showErrors ? validateStep() : null;
  const actObj = activityCatalog.find(a => a.id === form.activity);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={back} title={step === 'access' ? 'Access & Capacity' : 'New Outing'} showNotification={false} />

      <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 24 }}>

        {step === 'create' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: 20 }}>Craft your outing</Syne>

            <Label t={t}>Title</Label>
            <TextInput
              accessibilityLabel="Outing title" placeholder="e.g. Sunday Morning Run" placeholderTextColor={t.textDim} value={form.title}
              onChangeText={title => setForm(p => ({ ...p, title: title.slice(0, 80) }))} maxLength={80}
              style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 2, borderColor: t.borderHi, padding: 14, color: t.text, fontFamily: 'Syne_0', fontSize: 16, marginBottom: 16 }}
            />
            {form.title.length > 0 && !Validation.outingTitle(form.title).isValid && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>{Validation.outingTitle(form.title).error}</Sans>
            )}

            <Label t={t}>Cover image (optional)</Label>
            {coverPhoto ? (
              <View style={{ marginBottom: 16, gap: 8 }}>
                <View style={{ borderRadius: 12, borderWidth: 2, borderColor: t.borderHi, overflow: 'hidden', height: 144, backgroundColor: t.surface }}>
                  <Image source={{ uri: coverPhoto.uri }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
                </View>
                <Pressable accessibilityRole="button" onPress={() => setCoverPhoto(null)}
                  style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface }}>
                  <Sans size={12} weight="700" color={t.text}>Remove cover</Sans>
                </Pressable>
              </View>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel="Add outing cover image" onPress={() => {
                void launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.8, maxWidth: 1600, maxHeight: 1600 }).then(res => {
                  const asset = res.assets?.[0];
                  if (asset?.uri) setCoverPhoto({ uri: asset.uri, fileName: asset.fileName, mimeType: asset.type });
                }).catch(() => undefined);
              }}
                style={{ padding: 14, borderRadius: 12, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface, marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Sans size={14} weight="700" color={t.text}>Add cover image</Sans>
                <Sans size={12} color={t.textMute}>Choose photo</Sans>
              </Pressable>
            )}

            <Label t={t}>Activity</Label>
            <Pressable
              accessibilityRole="button" accessibilityLabel="Choose activity" onPress={() => setActivityPickerVisible(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: form.activity ? t.invBg : t.surface, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, marginBottom: 16 }}
            >
              {actObj ? <Text style={{ fontSize: 22 }}>{actObj.emoji}</Text> : null}
              <Sans size={14} weight="700" color={form.activity ? t.bg : t.textDim}>{actObj?.label || 'Select Activity'}</Sans>
              {!!form.activity && <Sans size={12} color={t.bg} style={{ marginLeft: 'auto' }}>Change</Sans>}
            </Pressable>
            <ActivityBubblePicker modal visible={activityPickerVisible} onClose={() => setActivityPickerVisible(false)}
              selected={form.activity ? [form.activity] : []}
              onToggle={id => { setForm(p => ({ ...p, activity: id })); setActivityPickerVisible(false); }}
              single title="Pick an Activity" showAddCustom />

            <Label t={t}>Location</Label>
            <OutingVenueInput value={form.location} onChange={location => setForm(p => ({ ...p, location }))} />
            {form.location.length > 0 && venueError(form.location) && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>{venueError(form.location)}</Sans>
            )}

            <View style={{ marginTop: 20 }}>
              <Label t={t}>When (date & time range)</Label>
              <OutingCalendar
                rangeMode
                date={dateTime}
                endDate={endDateTime}
                onRangeChange={(start, end) => {
                  setDateTime(start);
                  setEndDateTime(end);
                }}
              />
            </View>

            <View style={{ marginTop: 18 }}>
              <Label t={t}>Close joining by</Label>
              <JoinCutoffPicker start={dateTime} value={cutoff} onChange={setCutoff} />
            </View>

            <View style={{ marginTop: 16 }}>
              <Label t={t}>Description (optional)</Label>
              <TextInput
                accessibilityLabel="Outing description" placeholder="What should people know?" placeholderTextColor={t.textDim} value={form.outingDetails}
                onChangeText={v => setForm(p => ({ ...p, outingDetails: v.slice(0, 500) }))} maxLength={500} multiline
                style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 2, borderColor: t.borderHi, padding: 14, color: t.text, fontFamily: 'DMSans_1', minHeight: 80, textAlignVertical: 'top', marginBottom: 16 }}
              />

              <Label t={t}>Group chat name</Label>
              <TextInput
                accessibilityLabel="Group chat name" placeholder={form.title.trim() ? `${form.title.trim()} Crew` : 'e.g. Sunday Chess Crew'} placeholderTextColor={t.textDim} value={form.groupName}
                onChangeText={v => setForm(p => ({ ...p, groupName: v.slice(0, 60) }))} maxLength={60}
                style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 2, borderColor: t.borderHi, padding: 14, color: t.text, fontFamily: 'DMSans_1', marginBottom: 8 }}
              />
            </View>
          </View>
        )}

        {step === 'access' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: 20 }}>Set the rules</Syne>
            <Label t={t}>Who can join?</Label>

            <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, marginBottom: 20 }}>
              {([
                { key: 'public_open', label: 'Open', sub: 'Anyone can find and join instantly.' },
                { key: 'public_review', label: 'Host Approval', sub: 'Guests request a spot. People you invite can join directly.' },
                { key: 'private', label: 'Private', sub: 'Coming soon with Premium.' },
              ] as const).map((opt, i, arr) => (
                <Pressable
                  key={opt.key}
                  accessibilityRole="radio" accessibilityLabel={opt.label + '. ' + opt.sub}
                  accessibilityState={{ checked: access === opt.key, disabled: opt.key === 'private' }}
                  disabled={opt.key === 'private'}
                  onPress={opt.key === 'private' ? undefined : () => setAccess(opt.key)}
                  style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: opt.key === 'private' ? t.bg : access === opt.key ? t.surfaceHigh : t.surface }}
                >
                  <View style={{ flex: 1 }}>
                    <Sans size={14} weight="700" color={opt.key === 'private' ? t.textMute : t.text}>{opt.label}</Sans>
                    <Sans size={11} color={t.textMute}>{opt.sub}</Sans>
                  </View>
                  <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: access === opt.key ? t.accent : t.border, backgroundColor: access === opt.key ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    {access === opt.key ? <Text style={{ color: t.bg, fontSize: 10 }}>✓</Text> : null}
                  </View>
                </Pressable>
              ))}
            </View>

            <Label t={t}>Total capacity, including you</Label>
            <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, marginBottom: 16 }}>
              <View style={{ flexDirection: 'row' }}>
                {[5, 10, 20, 50, 100].map((n, i, arr) => (
                  <Pressable key={n} accessibilityRole="button" accessibilityLabel={n + ' total spots'} accessibilityState={{ selected: form.capacity === String(n) }} onPress={() => setForm(p => ({ ...p, capacity: String(n) }))}
                    style={{ flex: 1, paddingVertical: 12, alignItems: 'center', backgroundColor: form.capacity === String(n) ? t.text : t.surface, borderRightWidth: i < arr.length - 1 ? 1 : 0, borderRightColor: t.border }}>
                    <Sans size={13} weight="700" color={form.capacity === String(n) ? t.bg : t.text}>{n}</Sans>
                  </Pressable>
                ))}
              </View>
              <View style={{ borderTopWidth: 1, borderTopColor: t.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
                <Sans size={11} color={t.textDim} style={{ paddingVertical: 10 }}>Custom:</Sans>
                <TextInput accessibilityLabel="Custom capacity" placeholder="e.g. 75" placeholderTextColor={t.textDim} keyboardType="numeric"
                  value={form.capacity}
                  selectTextOnFocus
                  onChangeText={v => setForm(p => ({ ...p, capacity: v.replace(/\D/g, '') }))}
                  style={{ flex: 1, color: t.text, fontFamily: 'DMSans_1', fontSize: 14, paddingVertical: 8 }} />
              </View>
            </View>
            {validCapacity > 0 && !Validation.maxAttendees(validCapacity).isValid && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>{Validation.maxAttendees(validCapacity).error}</Sans>
            )}


          </View>
        )}

        {step === 'access' && showInviteBlock && (
          <View>
            <Pressable accessibilityRole="button" accessibilityLabel="Invite people or groups"
              accessibilityState={{ expanded: invitesOpen }} onPress={() => setInvitesOpen(value => !value)}
              style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Sans size={14} weight="600" color={t.text}>Invite people or groups</Sans>
              <Sans size={13} color={t.textMute}>{hasInvites ? invitedUsers.length + selectedGroupIds.length + ' selected' : 'Optional'}  {invitesOpen ? '−' : '+'}</Sans>
            </Pressable>
            {invitesOpen && <View>
              <Label t={t}>Your groups</Label>
              <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, marginBottom: 16 }}>
                {myGroups.length === 0 ? (
                  <View style={{ padding: 14 }}><Sans size={12} color={t.textDim}>No groups yet.</Sans></View>
                ) : myGroups.map((g, i) => {
                  const sel = selectedGroupIds.includes(g.id);
                  return (
                    <Pressable key={g.id} accessibilityRole="checkbox" accessibilityState={{ checked: sel }} onPress={() => toggleGroup(g.id)}
                      style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: i < myGroups.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}>
                      <View style={{ flex: 1 }}>
                        <Sans size={13} weight="700" color={t.text}>{g.name}</Sans>
                        <Sans size={10} color={t.textDim}>{g.activity}</Sans>
                      </View>
                      <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                        {sel ? <Text style={{ color: t.bg, fontSize: 10 }}>✓</Text> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <OutingInvitePeople owner={currentUserUid} selected={invitedPeople} onToggle={toggleUser} />
            </View>}
          </View>
        )}
      </ScrollView>

      <View style={{ borderTopWidth: 2, borderTopColor: t.borderHi, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: t.bg }}>
        {!!formError && <View accessibilityLiveRegion="polite"><Sans size={13} color={t.danger} style={{ marginBottom: 8 }}>{formError}</Sans></View>}
        <NeoBtn full invert onPress={next} disabled={publishing}>
          {publishing ? 'Publishing…' : step === 'access' ? 'Publish outing' : 'Choose access'}
        </NeoBtn>
      </View>

      <CustomPrompt visible={prompt.visible} title={prompt.title} message={prompt.message}
        primaryAction="OK"
        onPrimary={() => setPrompt(p => ({ ...p, visible: false }))}
        onClose={() => setPrompt(p => ({ ...p, visible: false }))} />
    </View>
  );
}


