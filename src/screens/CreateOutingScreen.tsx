import { OutingVenueInput } from '../components/OutingVenueInput';
import { venueError, venueWithPin } from '../services/outingVenue';
import React, { useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { BackHandler, Keyboard, View, ScrollView, Text, TextInput, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { OutingCalendar } from '../components/OutingCalendar';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { NeoBtn } from '../components/NeoBtn';
import { resolveActivityIds, useActivityCatalog } from '../services/activityService';
import { ActivityBubblePicker } from '../components/ActivityBubblePicker';
import { CustomPrompt } from '../components/CustomPrompt';
import { useAppStore } from '../store/appStore';
import { supabase } from '../services/supabaseClient';
import { usePeopleSearch } from '../services/usePeopleSearch';
import { outingScheduleWindow, validNewOutingDate } from '../services/outingSchedule';
import { Validation } from '../services/validation';
import { getCurrentCoordinates, requestLocationPermissionOS } from '../services/locationService';

type AccessType = 'public_open' | 'public_review';
type Step = 'create' | 'access';
const steps: { key: Step; label: string }[] = [
  { key: 'create', label: 'Create' },
  { key: 'access', label: 'Access' },
];

/* ─── Date/Time Helpers ─────────────────────────────────────────────── */
function pad(n: number) { return String(n).padStart(2, '0'); }
function fmtDate(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function fmtTime(d: Date) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
/* ─── Section Label ─────────────────────────────────────────────────── */
function Label({ children, t }: { children: string; t: any }) {
  return <Sans size={11} weight="700" color={t.textSub} style={{ marginBottom: 8, letterSpacing: 1.2, textTransform: 'uppercase' }}>{children}</Sans>;
}

/* ─── Step Indicator ────────────────────────────────────────────────── */
function StepIndicator({ steps, current, t, onBackTo }: { onBackTo: (key: Step) => void; steps: { key: Step; label: string }[]; current: Step; t: any }) {
  const currentIdx = steps.findIndex(s => s.key === current);
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.invBg, paddingHorizontal: 20, paddingVertical: 6, gap: 12 }}>
      {steps.map((s, i) => (
        <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={s.label} accessibilityState={{ selected: i === currentIdx, disabled: i >= currentIdx }} disabled={i >= currentIdx} onPress={() => onBackTo(s.key)} style={{ flex: 1, gap: 6, minHeight: 48, justifyContent: 'center' }}>
          <View style={{ height: 3, borderRadius: 2, backgroundColor: i === currentIdx ? t.accent : t.inv, opacity: i > currentIdx ? 0.35 : 1 }} />
          <Sans size={11} weight={i === currentIdx ? '700' : '500'} color={t.inv} style={{ letterSpacing: 0.5 }}>
            {s.label.toUpperCase()}
          </Sans>
        </Pressable>
      ))}
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════ */
/*  Create Outing Screen — Stepped Flow                                  */
/* ═══════════════════════════════════════════════════════════════════════ */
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
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [invitesOpen, setInvitesOpen] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const [step, setStep] = useState<Step>('create');
  const [form, setForm] = useState({ title: '', activity: 'coffee', groupName: '', location: '', outingDetails: '', capacity: '20' });
  const [dateTime, setDateTime] = useState(() => { const { min } = outingScheduleWindow(); min.setHours(9); return min; });
  const [activityPickerVisible, setActivityPickerVisible] = useState(false);
  const [access, setAccess] = useState<AccessType>('public_open');
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [invitedUsers, setInvitedUsers] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [prompt, setPrompt] = useState({ visible: false, title: '', message: '' });
  const [pinningVenue, setPinningVenue] = useState(false);

  const toggleGroup = (id: number) => setSelectedGroupIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleUser = (id: string) => setInvitedUsers(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);

  const { peopleResults, peopleLoading, peopleError } = usePeopleSearch(step === 'access' && access === 'public_review' && invitesOpen ? userSearch : '', currentUserUid);
  const filteredPeople = peopleResults.filter(person => person.id !== currentUserUid);
  const [publishing, setPublishing] = useState(false);
  const publishLock = React.useRef(false);
  const [requestId] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const hasInvites = invitedUsers.length > 0 || selectedGroupIds.length > 0;
  const validCapacity = Number(form.capacity);
  const showInviteBlock = access === 'public_review';
  const scheduleLabel = dateTime.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    + ' at ' + dateTime.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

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

  const pinCurrentLocation = async () => {
    if (pinningVenue) return;
    setPinningVenue(true);
    try {
      if (await requestLocationPermissionOS() !== 'granted') {
        throw new Error('Location permission is needed to pin this venue.');
      }
      const { latitude, longitude } = await getCurrentCoordinates();
      setForm(current => ({ ...current, location: venueWithPin(current.location, latitude, longitude) }));
    } catch (error) {
      setPrompt({ visible: true, title: 'Could not pin the venue', message: (error as { message?: string })?.message || 'Enter a Google Maps link instead.' });
    } finally {
      setPinningVenue(false);
    }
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
      if (__DEV__ && !currentUserUid) {
        const groupInvitees = (showInviteBlock ? selectedGroupIds : []).flatMap(id => groupMembers[id] || []);
        const { outingId } = createLocalOuting({
          title: form.title.trim(), activity: form.activity, date: fmtDate(dateTime), time: fmtTime(dateTime),
          location: form.location.trim(), outingDetails: form.outingDetails.trim(), max: validCapacity,
          visibility: 'public', joinMode: access === 'public_open' ? 'instant' : 'host_review',
          newGroupName: form.groupName.trim() || `${form.title.trim()} Crew`,
          invitedUserIds: [...new Set(groupInvitees.filter(id => id !== currentUserId))],
        });
        navigation.replace('OutingDetails', { outingId });
        return;
      }
      const [activity] = await resolveActivityIds(currentUserUid, [form.activity]);
      const { data, error } = await supabase.rpc('create_outing_v2', {
        p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        p_request_id: requestId,
        p_title: form.title.trim(),
        p_activity: activity,
        p_group_name: form.groupName.trim() || `${form.title.trim()} Crew`,
        p_location: form.location.trim(),
        p_details: form.outingDetails.trim(),
        p_start_time: dateTime.toISOString(),
        p_capacity: validCapacity,
        p_private: false,
        p_join_mode: access === 'public_open' ? 'instant' : 'host_review',
        p_people: showInviteBlock ? invitedUsers : [],
        p_groups: showInviteBlock ? selectedGroupIds : [],
      });
      if (error) throw error;
      const outingId = Number(data.outing_id);
      void syncBackendData({ force: true }).catch(() => undefined);
      navigation.replace('SharedItem', { kind: 'outing', id: outingId });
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
      <Header back onBack={back} title="New Outing" showNotification={false} />
      <StepIndicator steps={steps} current={step} t={t} onBackTo={changeStep} />

      <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 24 }}>

        {/* ═══════════ STEP: DETAILS ═══════════ */}
        {step === 'create' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: 20 }}>Craft your outing</Syne>

            <Label t={t}>Title</Label>
            <TextInput
              accessibilityLabel="Outing title" placeholder="e.g. Sunday Morning Run" placeholderTextColor={t.textDim} value={form.title}
              onChangeText={title => setForm(p => ({ ...p, title: title.slice(0, 80) }))} maxLength={80}
              style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'Syne_0', fontSize: 16, marginBottom: 16 }}
            />
            {form.title.length > 0 && !Validation.outingTitle(form.title).isValid && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>{Validation.outingTitle(form.title).error}</Sans>
            )}

            <Label t={t}>Activity</Label>
            <Pressable
              accessibilityRole="button" accessibilityLabel="Choose activity" onPress={() => setActivityPickerVisible(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: form.activity ? t.text : t.surface, borderWidth: 1, borderColor: form.activity ? t.text : t.border, marginBottom: 16 }}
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
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sp.sm, marginTop: 8, marginBottom: 4 }}>
              <Sans size={11} color={t.textMute} style={{ flex: 1 }}>Pin the venue so people can see how far away it is.</Sans>
              <Pressable accessibilityRole="button" accessibilityLabel="Use current location for venue" disabled={pinningVenue} onPress={() => void pinCurrentLocation()} style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 18, backgroundColor: t.surfaceHigh, opacity: pinningVenue ? 0.6 : 1 }}>
                <Sans size={11} weight="700" color={t.accent}>{pinningVenue ? 'Locating…' : 'Use my location'}</Sans>
              </Pressable>
            </View>
            {form.location.length > 0 && venueError(form.location) && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>{venueError(form.location)}</Sans>
            )}

            <View style={{ marginTop: 20 }}>
              <Label t={t}>When</Label>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                {([
                  { label: 'Morning', daysOffset: 1, hour: 9 },
                  { label: 'Evening', daysOffset: 1, hour: 18 },
                  { label: 'Weekend', daysOffset: ((6 - new Date().getDay() + 7) % 7) || 7, hour: 10 },
                ] as const).map((preset) => {
                  const target = new Date();
                  target.setDate(target.getDate() + preset.daysOffset);
                  target.setHours(preset.hour, 0, 0, 0);
                  const active = fmtDate(dateTime) === fmtDate(target) && dateTime.getHours() === preset.hour;
                  return (
                    <Pressable
                      key={preset.label}
                      accessibilityRole="button"
                      onPress={() => setDateTime(target)}
                      style={{
                        flex: 1,
                        minHeight: 44,
                        paddingHorizontal: 6,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: active ? t.accent : t.border,
                        backgroundColor: active ? t.surfaceHigh : t.surface,
                        alignItems: 'center',
                      }}
                    >
                      <Sans size={12} weight="700" color={active ? t.accent : t.textSub} numberOfLines={1}>{preset.label}</Sans>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={'Date and time, ' + scheduleLabel}
              accessibilityState={{ expanded: scheduleOpen }} onPress={() => setScheduleOpen(value => !value)}
              style={{ minHeight: 76, borderRadius: 14, borderWidth: 1, borderColor: scheduleOpen ? t.accent : t.border, backgroundColor: t.surface,
                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14 }}>
              <Syne size={17} style={{ flex: 1, color: t.text }}>{scheduleLabel}</Syne>
              <View style={{ minWidth: 54, minHeight: 36, borderRadius: 18, backgroundColor: scheduleOpen ? t.accent : t.surfaceHigh, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 }}>
                <Sans size={12} weight="700" color={scheduleOpen ? t.inv : t.text}>{scheduleOpen ? 'Done' : 'Edit'}</Sans>
              </View>
            </Pressable>
            {scheduleOpen && <View style={{ marginTop: 10 }}>
              <OutingCalendar date={dateTime} onChange={setDateTime} />
            </View>}

            <View style={{ marginTop: 16 }}>
              <Label t={t}>Description (optional)</Label>
              <TextInput
                accessibilityLabel="Outing description" placeholder="What should people know?" placeholderTextColor={t.textDim} value={form.outingDetails}
                onChangeText={v => setForm(p => ({ ...p, outingDetails: v.slice(0, 500) }))} maxLength={500} multiline
                style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'DMSans_1', minHeight: 80, textAlignVertical: 'top', marginBottom: 16 }}
              />

              <Label t={t}>Group chat name</Label>
              <TextInput
                accessibilityLabel="Group chat name" placeholder={form.title.trim() ? `${form.title.trim()} Crew` : 'e.g. Sunday Chess Crew'} placeholderTextColor={t.textDim} value={form.groupName}
                onChangeText={v => setForm(p => ({ ...p, groupName: v.slice(0, 60) }))} maxLength={60}
                style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'DMSans_1', marginBottom: 8 }}
              />
            </View>
          </View>
        )}

        {/* ═══════════ STEP: ACCESS ═══════════ */}
        {step === 'access' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: 20 }}>Set the rules</Syne>
            <Label t={t}>Who can join?</Label>

            <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: t.border, marginBottom: 20 }}>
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
            <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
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

            <View style={{ backgroundColor: t.surfaceHigh, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, gap: 4, marginTop: 4 }}>
              <Sans size={10} weight="700" color={t.accent} style={{ textTransform: 'uppercase', letterSpacing: 0.7 }}>Outing Preview</Sans>
              <Syne size={16} style={{ color: t.text }}>{form.title.trim() || 'Untitled Outing'}</Syne>
              <Sans size={12} color={t.textSub}>{scheduleLabel} · {form.location.trim() || 'Venue TBD'}</Sans>
              <Sans size={12} color={t.textMute}>
                {access === 'public_open' ? 'Open to join' : 'Host approval'} · {form.capacity || '20'} spots
              </Sans>
            </View>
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
              {/* Groups */}
              <Label t={t}>Your groups</Label>
              <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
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

              {/* Individuals */}
              <Label t={t}>People</Label>
              <TextInput placeholder="Search by name…" placeholderTextColor={t.textDim} value={userSearch} onChangeText={setUserSearch}
                style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, paddingHorizontal: 14, paddingVertical: 10, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 13, marginBottom: 8 }} />
              <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: 14, overflow: 'hidden' }}>
                {filteredPeople.length === 0 ? (
                  <View style={{ padding: 14 }}><Sans size={12} color={t.textDim}>{peopleError || (peopleLoading ? 'Searching…' : userSearch.trim().length < 2 ? 'Enter at least two characters.' : 'No results.')}</Sans></View>
                ) : filteredPeople.map((person, i) => {
                  const sel = invitedUsers.includes(person.id);
                  return (
                    <Pressable key={person.id} accessibilityRole="checkbox" accessibilityState={{ checked: sel }} onPress={() => toggleUser(person.id)}
                      style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: i < filteredPeople.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}>
                      <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: sel ? t.accent : t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg, marginRight: 10 }}>
                        <Sans size={11} weight="700" color={t.text}>{(person.name || person.username || '?').slice(0, 2).toUpperCase()}</Sans>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Sans size={13} color={t.text}>{person.name || person.username || 'Member'}</Sans>
                        <Sans size={10} color={t.textDim}>{person.bio?.slice(0, 40)}{(person.bio?.length ?? 0) > 40 ? '…' : ''}</Sans>
                      </View>
                      <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                        {sel ? <Text style={{ color: t.bg, fontSize: 10 }}>✓</Text> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>}
          </View>
        )}
      </ScrollView>

      {/* ── Bottom CTA ───────────────────────────────── */}
      <View style={{ borderTopWidth: 1, borderTopColor: t.border, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: t.bg }}>
        {!!formError && <View accessibilityLiveRegion="polite"><Sans size={13} color={t.danger} style={{ marginBottom: 8 }}>{formError}</Sans></View>}
        <NeoBtn full onPress={next} disabled={publishing}>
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


