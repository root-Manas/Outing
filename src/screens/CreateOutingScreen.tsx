import { OutingVenueInput } from '../components/OutingVenueInput';
import { venueError } from '../services/outingVenue';
import React, { useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { BackHandler, Keyboard, View, ScrollView, Text, TextInput, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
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

type AccessType = 'public_open' | 'public_review' | 'private';
type Step = 'details' | 'when' | 'access' | 'invite';

/* ─── Date/Time Helpers ─────────────────────────────────────────────── */
function pad(n: number) { return String(n).padStart(2, '0'); }
function fmtDate(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function fmtTime(d: Date) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
/* ─── Section Label ─────────────────────────────────────────────────── */
function Label({ children, t }: { children: string; t: any }) {
  return <Sans size={13} weight="600" color={t.textSub} style={{ marginBottom: 6 }}>{children}</Sans>;
}

/* ─── Step Indicator ────────────────────────────────────────────────── */
function StepIndicator({ steps, current, t, onBackTo }: { onBackTo: (key: Step) => void; steps: { key: Step; label: string }[]; current: Step; t: any }) {
  const currentIdx = steps.findIndex(s => s.key === current);
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.border, gap: 4 }}>
      {steps.map((s, i) => (
        <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={s.label} disabled={i >= currentIdx} onPress={() => onBackTo(s.key)} style={{ flex: 1, gap: 5, paddingVertical: 5 }}>
          <View style={{ height: 3, borderRadius: 2, backgroundColor: i <= currentIdx ? t.text : t.border }} />
          <Sans size={11} weight={i === currentIdx ? '700' : '500'} color={i <= currentIdx ? t.text : t.textDim} style={{ letterSpacing: 0.5 }}>
            {s.label}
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
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const [step, setStep] = useState<Step>('details');
  const [form, setForm] = useState({ title: '', activity: 'coffee', groupName: '', location: '', outingDetails: '', capacity: '20' });
  const [dateTime, setDateTime] = useState(() => { const { min } = outingScheduleWindow(); min.setHours(9); return min; });
  const [activityPickerVisible, setActivityPickerVisible] = useState(false);
  const [access, setAccess] = useState<AccessType>('public_open');
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [invitedUsers, setInvitedUsers] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [prompt, setPrompt] = useState({ visible: false, title: '', message: '' });

  const toggleGroup = (id: number) => setSelectedGroupIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleUser = (id: string) => setInvitedUsers(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);

  const { peopleResults, peopleLoading, peopleError } = usePeopleSearch(userSearch, currentUserUid);
  const filteredPeople = peopleResults.filter(person => person.id !== currentUserUid);
  const [publishing, setPublishing] = useState(false);
  const publishLock = React.useRef(false);
  const [requestId] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const hasInvites = invitedUsers.length > 0 || selectedGroupIds.length > 0;
  const validCapacity = useMemo(() => { const n = parseInt(form.capacity, 10); return isNaN(n) ? 0 : n; }, [form.capacity]);

  const showInviteBlock = access === 'public_review' || access === 'private';
  const mustInvite = access === 'private';

  const STEPS: { key: Step; label: string }[] = [
    { key: 'details', label: 'Details' },
    { key: 'when', label: 'When' },
    { key: 'access', label: 'Access' },
    ...(showInviteBlock ? [{ key: 'invite' as Step, label: 'Invite' }] : []),
  ];

  const currentStepIdx = STEPS.findIndex(s => s.key === step);
  const isLastStep = currentStepIdx === STEPS.length - 1;

  const validateStep = (current = step): string | null => {
    if (current === 'details') {
      const vTitle = Validation.outingTitle(form.title);
      if (!vTitle.isValid) return vTitle.error;
      if (!form.activity) return 'Choose an activity.';
      const invalidVenue = venueError(form.location);
      if (invalidVenue) return invalidVenue;
    }
    if (current === 'when') {
      const vDate = Validation.outingDate(fmtDate(dateTime), fmtTime(dateTime));
      if (!vDate.isValid) return vDate.error;
      if (!validNewOutingDate(dateTime)) return 'Choose a date from tomorrow through six months ahead.';
    }
    if (current === 'access') {
      const vCap = Validation.maxAttendees(validCapacity);
      if (!vCap.isValid) return vCap.error;
    }
    if (current === 'invite') {
      if (mustInvite && !hasInvites) return 'Private outings need at least one invitee.';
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
    if (isLastStep) { submit(); return; }
    changeStep(STEPS[currentStepIdx + 1].key);
  };

  const back = () => {
    if (currentStepIdx > 0) changeStep(STEPS[currentStepIdx - 1].key);
    else navigation.goBack();
  };

  const previousStep = STEPS[currentStepIdx - 1]?.key;
  useFocusEffect(React.useCallback(() => {
    if (!previousStep) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!publishLock.current) { setShowErrors(false); setStep(previousStep); }
      return true;
    });
    return () => listener.remove();
  }, [previousStep]));

  const submit = async () => {
    if (publishLock.current) return;
    for (const item of STEPS) {
      const error = validateStep(item.key);
      if (error) {
        setStep(item.key);
        changeStep(item.key);
        setShowErrors(true);
        return;
      }
    }
    publishLock.current = true;
    setPublishing(true);
    try {
      if (__DEV__ && !currentUserUid) {
        const groupInvitees = selectedGroupIds.flatMap(id => groupMembers[id] || []);
        const { outingId } = createLocalOuting({
          title: form.title.trim(), activity: form.activity, date: fmtDate(dateTime), time: fmtTime(dateTime),
          location: form.location.trim(), outingDetails: form.outingDetails.trim(), max: validCapacity,
          visibility: access === 'private' ? 'private' : 'public', joinMode: access === 'public_open' ? 'instant' : 'host_review',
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
        p_private: access === 'private',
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
      <StepIndicator steps={STEPS} current={step} t={t} onBackTo={changeStep} />

      <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 24 }}>

        {/* ═══════════ STEP: DETAILS ═══════════ */}
        {step === 'details' && (
          <View>
            <Syne size={24} style={{ color: t.text, marginBottom: 18 }}>Plan an outing</Syne>

            <Label t={t}>Title</Label>
            <TextInput
              placeholder="e.g. Sunday Morning Run" placeholderTextColor={t.textDim} value={form.title}
              onChangeText={title => setForm(p => ({ ...p, title: title.slice(0, 80) }))} maxLength={80}
              style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'Syne_0', fontSize: 16, marginBottom: 8 }}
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
              <Sans size={11} color={form.activity ? t.bg : t.textDim} style={{ marginLeft: 'auto', opacity: 0.7 }}>Change</Sans>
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

            <Pressable accessibilityRole="button" accessibilityState={{ expanded: optionalOpen }} onPress={() => setOptionalOpen(value => !value)}
              style={{ minHeight: 44, marginVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Sans size={14} weight="600" color={t.text}>Description and group name</Sans>
              <Sans size={18} color={t.textMute}>{optionalOpen ? '−' : '+'}</Sans>
            </Pressable>
            {optionalOpen && <View>
            <Label t={t}>Description</Label>
            <TextInput
              placeholder="What should people know?" placeholderTextColor={t.textDim} value={form.outingDetails}
              onChangeText={v => setForm(p => ({ ...p, outingDetails: v.slice(0, 500) }))} maxLength={500} multiline
              style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'DMSans_1', minHeight: 80, textAlignVertical: 'top', marginBottom: 16 }}
            />

            <Label t={t}>Group chat name</Label>
            <TextInput
              placeholder={form.title ? `${form.title} Crew` : 'e.g. Sunday Chess Crew'} placeholderTextColor={t.textDim} value={form.groupName}
              onChangeText={v => setForm(p => ({ ...p, groupName: v.slice(0, 60) }))} maxLength={60}
              style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'DMSans_1', marginBottom: 8 }}
            />
            </View>}
          </View>
        )}

        {/* ═══════════ STEP: WHEN ═══════════ */}
        {step === 'when' && (
          <View>
            <Syne size={24} style={{ color: t.text, marginBottom: 6 }}>Date and time</Syne>
            <Sans size={13} color={t.textMute} style={{ marginBottom: 18 }}>Choose a day from tomorrow through six months ahead.</Sans>
            <OutingCalendar date={dateTime} onChange={setDateTime} />
          </View>
        )}

        {/* ═══════════ STEP: ACCESS ═══════════ */}
        {step === 'access' && (
          <View>
            <Syne size={24} style={{ color: t.text, marginBottom: 4 }}>Who can join?</Syne>



            <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: t.border, marginBottom: 20 }}>
              {([
                { key: 'public_open', label: 'Open', sub: 'Anyone can find and join instantly.' },
                { key: 'public_review', label: 'Host Approval', sub: 'People can find the outing and request a spot.' },
                { key: 'private', label: 'Private', sub: 'Not listed publicly. Invite only.' },
              ] as const).map((opt, i, arr) => (
                <Pressable
                  key={opt.key}
                  onPress={() => { setAccess(opt.key); setSelectedGroupIds([]); setInvitedUsers([]); setUserSearch(''); }}
                  style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: access === opt.key ? t.surfaceHigh : t.surface }}
                >
                  <View style={{ flex: 1 }}>
                    <Sans size={14} weight="700" color={t.text}>{opt.label}</Sans>
                    <Sans size={11} color={t.textDim}>{opt.sub}</Sans>
                  </View>
                  <View style={{ width: 18, height: 18, borderWidth: 2, borderColor: access === opt.key ? t.accent : t.border, backgroundColor: access === opt.key ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    {access === opt.key ? <Text style={{ color: '#fff', fontSize: 10 }}>✓</Text> : null}
                  </View>
                </Pressable>
              ))}
            </View>

            <Label t={t}>Total capacity, including you</Label>
            <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
              <View style={{ flexDirection: 'row' }}>
                {[5, 10, 20, 50, 100].map((n, i, arr) => (
                  <Pressable key={n} onPress={() => setForm(p => ({ ...p, capacity: String(n) }))}
                    style={{ flex: 1, paddingVertical: 12, alignItems: 'center', backgroundColor: form.capacity === String(n) ? t.text : t.surface, borderRightWidth: i < arr.length - 1 ? 1 : 0, borderRightColor: t.border }}>
                    <Sans size={13} weight="700" color={form.capacity === String(n) ? t.bg : t.text}>{n}</Sans>
                  </Pressable>
                ))}
              </View>
              <View style={{ borderTopWidth: 1, borderTopColor: t.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
                <Sans size={11} color={t.textDim} style={{ paddingVertical: 10 }}>Custom:</Sans>
                <TextInput placeholder="e.g. 75" placeholderTextColor={t.textDim} keyboardType="numeric"
                  value={form.capacity}
                  selectTextOnFocus
                  onChangeText={v => setForm(p => ({ ...p, capacity: v.replace(/\D/g, '') }))}
                  style={{ flex: 1, color: t.text, fontFamily: 'DMSans_1', fontSize: 14, paddingVertical: 8 }} />
                {form.capacity ? <Sans size={12} weight="700" color={t.accent}>{form.capacity} total</Sans> : null}
              </View>
            </View>
            {validCapacity > 0 && !Validation.maxAttendees(validCapacity).isValid && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>{Validation.maxAttendees(validCapacity).error}</Sans>
            )}
          </View>
        )}

        {/* ═══════════ STEP: INVITE ═══════════ */}
        {step === 'invite' && (
          <View>
            <Syne size={24} style={{ color: t.text, marginBottom: 4 }}>Bring your people</Syne>
            <Sans size={13} color={t.textDim} style={{ marginBottom: 24 }}>
              {mustInvite ? 'Private outings need at least one invite to go live.' : 'Optional — send a heads-up to the right crowd.'}
            </Sans>

            {hasInvites ? (
              <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, padding: 12, marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Sans size={13} weight="700" color={t.text}>{invitedUsers.length} people · {selectedGroupIds.length} groups selected</Sans>
              </View>
            ) : null}

            {/* Groups */}
            <Label t={t}>From Your Groups</Label>
            <View style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
              {myGroups.length === 0 ? (
                <View style={{ padding: 14 }}><Sans size={12} color={t.textDim}>No groups yet.</Sans></View>
              ) : myGroups.map((g, i) => {
                const sel = selectedGroupIds.includes(g.id);
                return (
                  <Pressable key={g.id} onPress={() => toggleGroup(g.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: i < myGroups.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}>
                    <View style={{ flex: 1 }}>
                      <Sans size={13} weight="700" color={t.text}>{g.name}</Sans>
                      <Sans size={10} color={t.textDim}>{g.activity}</Sans>
                    </View>
                    <View style={{ width: 18, height: 18, borderWidth: 2, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {sel ? <Text style={{ color: '#fff', fontSize: 10 }}>✓</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Individuals */}
            <Label t={t}>Individuals</Label>
            <TextInput placeholder="Search by name…" placeholderTextColor={t.textDim} value={userSearch} onChangeText={setUserSearch}
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, paddingHorizontal: 14, paddingVertical: 10, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 13, marginBottom: 8 }} />
            <View style={{ borderWidth: 1, borderColor: mustInvite && !hasInvites ? t.accent : t.border }}>
              {filteredPeople.length === 0 ? (
                <View style={{ padding: 14 }}><Sans size={12} color={t.textDim}>{peopleError || (peopleLoading ? 'Searching…' : userSearch.trim().length < 2 ? 'Enter at least two characters.' : 'No results.')}</Sans></View>
              ) : filteredPeople.map((person, i) => {
                const sel = invitedUsers.includes(person.id);
                return (
                  <Pressable key={person.id} onPress={() => toggleUser(person.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: i < filteredPeople.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}>
                    <View style={{ width: 30, height: 30, borderWidth: 2, borderColor: sel ? t.accent : t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg, marginRight: 10 }}>
                      <Sans size={11} weight="700" color={t.text}>{(person.name || person.username || '?').slice(0, 2).toUpperCase()}</Sans>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Sans size={13} color={t.text}>{person.name || person.username || 'Member'}</Sans>
                      <Sans size={10} color={t.textDim}>{person.bio?.slice(0, 40)}{(person.bio?.length ?? 0) > 40 ? '…' : ''}</Sans>
                    </View>
                    <View style={{ width: 18, height: 18, borderWidth: 2, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {sel ? <Text style={{ color: '#fff', fontSize: 10 }}>✓</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {/* ── Bottom CTA ───────────────────────────────── */}
      <View style={{ borderTopWidth: 1, borderTopColor: t.border, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: t.bg }}>
        {!!formError && <View accessibilityLiveRegion="polite"><Sans size={13} color={t.danger} style={{ marginBottom: 8 }}>{formError}</Sans></View>}
        <NeoBtn invert small full style={{ borderRadius: 14, minHeight: 44, elevation: 0, shadowOpacity: 0 }} onPress={next} disabled={publishing}>
          {publishing ? 'Publishing…' : isLastStep ? 'Publish outing' : step === 'details' ? 'Choose date and time' : step === 'when' ? 'Choose access' : 'Choose invitees'}
        </NeoBtn>
      </View>

      <CustomPrompt visible={prompt.visible} title={prompt.title} message={prompt.message}
        primaryAction="OK"
        onPrimary={() => setPrompt(p => ({ ...p, visible: false }))}
        onClose={() => setPrompt(p => ({ ...p, visible: false }))} />
    </View>
  );
}


