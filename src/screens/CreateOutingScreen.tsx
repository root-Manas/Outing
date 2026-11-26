import { OutingVenueInput } from '../components/OutingVenueInput';
import React, { useMemo, useState } from 'react';
import { View, ScrollView, Text, TextInput, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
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
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function buildDays(year: number, month: number) {
  return Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => i + 1);
}

function fmtDate(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function fmtTime(d: Date) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function fmtDisplay(d: Date) { return `${MONTHS[d.getMonth()]} ${pad(d.getDate())}, ${d.getFullYear()}  ·  ${fmtTime(d)}`; }

/* ─── Section Label ─────────────────────────────────────────────────── */
function Label({ children, t }: { children: string; t: any }) {
  return <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1.5, marginBottom: 8, textTransform: 'uppercase' }}>{children}</Sans>;
}

/* ─── Step Indicator ────────────────────────────────────────────────── */
function StepIndicator({ steps, current, t }: { steps: { key: Step; label: string }[]; current: Step; t: any }) {
  const currentIdx = steps.findIndex(s => s.key === current);
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.border, gap: 4 }}>
      {steps.map((s, i) => (
        <View key={s.key} style={{ flex: 1, gap: 4 }}>
          <View style={{ height: 3, backgroundColor: i <= currentIdx ? t.text : t.border }} />
          <Sans size={8} weight={i === currentIdx ? '700' : '500'} color={i <= currentIdx ? t.text : t.textDim} style={{ letterSpacing: 0.5 }}>
            {s.label.toUpperCase()}
          </Sans>
        </View>
      ))}
    </View>
  );
}

/* ─── DateTimeSelector ──────────────────────────────────────────────── */
function DateTimeSelector({ date, onChange, t, minDate }: { date: Date; onChange: (d: Date) => void; t: any; minDate: Date }) {
  const { min: now, max: maxDate } = outingScheduleWindow(minDate);
  const y = date.getFullYear(), mo = date.getMonth(), d = date.getDate(), h = date.getHours(), mi = date.getMinutes();
  const days = buildDays(y, mo);

  const [hourDraft, setHourDraft] = React.useState(pad(h));
  const [minuteDraft, setMinuteDraft] = React.useState(pad(mi));
  React.useEffect(() => setHourDraft(pad(h)), [h]);
  React.useEffect(() => setMinuteDraft(pad(mi)), [mi]);


  const isDisabledMonth = (monthIdx: number) => {
    const candidateYear = monthIdx < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
    const candidate = new Date(candidateYear, monthIdx, 1);
    return candidate < new Date(now.getFullYear(), now.getMonth(), 1) || candidate > maxDate;
  };
  const pastDay = (day: number) => {
    const value = new Date(y, mo, day);
    return value < now || value > maxDate;
  };
  const minHour = 0;

  const set = (field: string, val: number) => {
    const next = new Date(date);
    if (field === 'mo') {
      const targetYear = val < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
      next.setFullYear(targetYear, val, Math.min(d, buildDays(targetYear, val).length));
    }
    if (field === 'd') next.setDate(val);
    if (field === 'h') next.setHours(val);
    if (field === 'mi') next.setMinutes(val);
    if (next < now) next.setFullYear(now.getFullYear(), now.getMonth(), now.getDate());
    if (next > maxDate) next.setFullYear(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate());
    onChange(next);
  };

  const stepHour = (delta: number) => set('h', Math.min(23, Math.max(minHour, h + delta)));
  const stepMinute = (delta: number) => set('mi', mi + delta * 15);

  const cell = (active: boolean, disabled: boolean): any => ({
    paddingHorizontal: 10, paddingVertical: 8, marginRight: 4,
    backgroundColor: active ? t.text : t.surface,
    borderWidth: 1, borderColor: active ? t.text : t.border,
    opacity: disabled ? 0.3 : 1,
  });

  return (
    <View style={{ borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
      {/* Month */}
      <View style={{ borderBottomWidth: 1, borderBottomColor: t.border, padding: 10 }}>
        <Label t={t}>Month</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {MONTHS.map((m, i) => (
            <Pressable key={m} onPress={() => !isDisabledMonth(i) && set('mo', i)} style={cell(mo === i, isDisabledMonth(i))}>
              <Sans size={11} weight="700" color={mo === i ? t.bg : t.textDim}>{m}</Sans>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {/* Day */}
      <View style={{ borderBottomWidth: 1, borderBottomColor: t.border, padding: 10 }}>
        <Label t={t}>Day</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {days.map((day) => (
            <Pressable key={day} onPress={() => !pastDay(day) && set('d', day)} style={cell(d === day, pastDay(day))}>
              <Sans size={11} weight="700" color={d === day ? t.bg : t.textDim}>{pad(day)}</Sans>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {/* Hour + Minute */}
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, padding: 12, borderRightWidth: 1, borderRightColor: t.border, alignItems: 'center' }}>
          <Label t={t}>Hour</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable onPress={() => stepHour(-1)} style={{ width: 32, height: 32, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
              <Sans size={16} weight="700" color={t.text}>−</Sans>
            </Pressable>
            <TextInput value={hourDraft} onChangeText={v => { const d = v.replace(/\D/g, ''); setHourDraft(d === '' ? '' : String(Math.min(23, parseInt(d, 10)))); }}
              onBlur={() => { const n = parseInt(hourDraft.replace(/\D/g, ''), 10); const c = isNaN(n) ? h : Math.min(23, Math.max(minHour, n)); set('h', c); setHourDraft(pad(c)); }}
              keyboardType="numeric" maxLength={2} selectTextOnFocus
              style={{ fontSize: 24, fontFamily: 'Syne_800ExtraBold', color: t.text, minWidth: 40, textAlign: 'center', borderBottomWidth: 1, borderBottomColor: t.border }} />
            <Pressable onPress={() => stepHour(1)} style={{ width: 32, height: 32, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
              <Sans size={16} weight="700" color={t.text}>+</Sans>
            </Pressable>
          </View>
        </View>
        <View style={{ flex: 1, padding: 12, alignItems: 'center' }}>
          <Label t={t}>Minute</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable onPress={() => stepMinute(-1)} style={{ width: 32, height: 32, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
              <Sans size={16} weight="700" color={t.text}>−</Sans>
            </Pressable>
            <TextInput value={minuteDraft} onChangeText={v => { const d = v.replace(/\D/g, ''); setMinuteDraft(d === '' ? '' : String(Math.min(59, parseInt(d, 10)))); }}
              onBlur={() => { const n = parseInt(minuteDraft.replace(/\D/g, ''), 10); const r = isNaN(n) ? mi : Math.min(59, Math.max(0, n)); set('mi', r); setMinuteDraft(pad(r)); }}
              keyboardType="numeric" maxLength={2} selectTextOnFocus
              style={{ fontSize: 24, fontFamily: 'Syne_800ExtraBold', color: t.text, minWidth: 40, textAlign: 'center', borderBottomWidth: 1, borderBottomColor: t.border }} />
            <Pressable onPress={() => stepMinute(1)} style={{ width: 32, height: 32, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
              <Sans size={16} weight="700" color={t.text}>+</Sans>
            </Pressable>
          </View>
        </View>
      </View>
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
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(9, 0, 0, 0);

  const [step, setStep] = useState<Step>('details');
  const [form, setForm] = useState({ title: '', activity: 'coffee', groupName: '', location: '', outingDetails: '', capacity: '20' });
  const [dateTime, setDateTime] = useState(tomorrow);
  const [activityPickerVisible, setActivityPickerVisible] = useState(false);
  const [access, setAccess] = useState<AccessType>('public_open');
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [invitedUsers, setInvitedUsers] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string; success?: boolean; outingId?: number }>({ visible: false, title: '', message: '' });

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

  const validateStep = (): string | null => {
    if (step === 'details') {
      const vTitle = Validation.outingTitle(form.title);
      if (!vTitle.isValid) return vTitle.error;
      if (!form.activity) return 'Choose an activity.';
      if (!form.location.trim()) return 'Please add a location.';
    }
    if (step === 'when') {
      const vDate = Validation.outingDate(fmtDate(dateTime), fmtTime(dateTime));
      if (!vDate.isValid) return vDate.error;
      if (!validNewOutingDate(dateTime)) return 'Choose a date from tomorrow through six months ahead.';
    }
    if (step === 'access') {
      const vCap = Validation.maxAttendees(validCapacity);
      if (!vCap.isValid) return vCap.error;
    }
    if (step === 'invite') {
      if (mustInvite && !hasInvites) return 'Private outings need at least one invitee.';
    }
    return null;
  };

  const next = () => {
    const err = validateStep();
    if (err) { setPrompt({ visible: true, title: 'Hold on', message: err }); return; }
    if (isLastStep) { submit(); return; }
    setStep(STEPS[currentStepIdx + 1].key);
  };

  const back = () => {
    if (currentStepIdx > 0) setStep(STEPS[currentStepIdx - 1].key);
    else navigation.goBack();
  };

  const submit = async () => {
    if (publishLock.current) return;
    if (!validNewOutingDate(dateTime)) {
      setStep('when');
      setPrompt({ visible: true, title: 'Choose a new date', message: 'Choose a date from tomorrow through six months ahead.' });
      return;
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
        setPrompt({ visible: true, success: true, outingId, title: 'Outing created', message: 'Saved on this development device.' });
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
      const invitedCount = Number(data.invited_count);
      void syncBackendData({ force: true }).catch(() => undefined);
      setPrompt({ visible: true, success: true, outingId, title: "You're live 🎉", message:
        invitedCount ? `Your outing was published and ${invitedCount} invitation(s) sent.` : 'Your outing was published.' });
    } catch (error) {
      const message = (error as { message?: string })?.message || 'Please try again.';
      setPrompt({ visible: true, title: 'Could not publish outing', message });
    } finally {
      publishLock.current = false;
      setPublishing(false);
    }
  };

  const actObj = activityCatalog.find(a => a.id === form.activity);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={back} title="New Outing" showNotification={false} />
      <StepIndicator steps={STEPS} current={step} t={t} />

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 120 }}>

        {/* ═══════════ STEP: DETAILS ═══════════ */}
        {step === 'details' && (
          <View>
            <Syne size={24} style={{ color: t.text, marginBottom: 4 }}>Craft your outing</Syne>
            <Sans size={13} color={t.textDim} style={{ marginBottom: 24 }}>Give it a name, pick the vibe, and drop a pin.</Sans>

            <Label t={t}>Title</Label>
            <TextInput
              placeholder="e.g. Sunday Morning Run" placeholderTextColor={t.textDim} value={form.title}
              onChangeText={title => setForm(p => ({ ...p, title: title.slice(0, 80) }))} maxLength={80}
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'Syne_0', fontSize: 16, marginBottom: 8 }}
            />
            {form.title.length > 0 && !Validation.outingTitle(form.title).isValid && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>{Validation.outingTitle(form.title).error}</Sans>
            )}

            <Label t={t}>Activity</Label>
            <Pressable
              onPress={() => setActivityPickerVisible(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, backgroundColor: form.activity ? t.text : t.surface, borderWidth: 1, borderColor: form.activity ? t.text : t.border, marginBottom: 16 }}
            >
              {actObj ? <Text style={{ fontSize: 22 }}>{actObj.emoji}</Text> : null}
              <Sans size={14} weight="700" color={form.activity ? t.bg : t.textDim}>{actObj?.label || 'Select Activity'}</Sans>
              <Sans size={11} color={form.activity ? t.bg : t.textDim} style={{ marginLeft: 'auto', opacity: 0.7 }}>Change</Sans>
            </Pressable>
            <ActivityBubblePicker modal visible={activityPickerVisible} onClose={() => setActivityPickerVisible(false)}
              selected={form.activity ? [form.activity] : []}
              onToggle={id => { setForm(p => ({ ...p, activity: p.activity === id ? '' : id })); setActivityPickerVisible(false); }}
              single title="Pick an Activity" showAddCustom />

            <Label t={t}>Location</Label>
            <OutingVenueInput value={form.location} onChange={location => setForm(p => ({ ...p, location }))} />
            {form.location.length > 0 && form.location.trim().length < 2 && (
              <Sans size={11} color={t.danger} style={{ marginBottom: 12 }}>Please enter a specific location.</Sans>
            )}

            <Label t={t}>Details (optional)</Label>
            <TextInput
              placeholder="What should people know?" placeholderTextColor={t.textDim} value={form.outingDetails}
              onChangeText={v => setForm(p => ({ ...p, outingDetails: v.slice(0, 500) }))} maxLength={500} multiline
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'DMSans_1', minHeight: 80, textAlignVertical: 'top', marginBottom: 16 }}
            />

            <Label t={t}>Group Chat Name</Label>
            <Sans size={11} color={t.textDim} style={{ marginBottom: 8 }}>Every outing auto-creates a group chat.</Sans>
            <TextInput
              placeholder={form.title ? `${form.title} Crew` : 'e.g. Sunday Chess Crew'} placeholderTextColor={t.textDim} value={form.groupName}
              onChangeText={v => setForm(p => ({ ...p, groupName: v.slice(0, 60) }))} maxLength={60}
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 14, color: t.text, fontFamily: 'DMSans_1', marginBottom: 8 }}
            />
          </View>
        )}

        {/* ═══════════ STEP: WHEN ═══════════ */}
        {step === 'when' && (
          <View>
            <Syne size={24} style={{ color: t.text, marginBottom: 4 }}>Pick your moment</Syne>
            <Sans size={13} color={t.textDim} style={{ marginBottom: 24 }}>Schedule up to 6 months out. The best plans start here.</Sans>

            <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 16, marginBottom: 16 }}>
              <Sans size={10} weight="700" color={t.textDim} style={{ letterSpacing: 1, marginBottom: 6 }}>SELECTED</Sans>
              <Syne size={18} style={{ color: t.text }}>{fmtDisplay(dateTime)}</Syne>
            </View>

            <DateTimeSelector date={dateTime} onChange={setDateTime} t={t} minDate={new Date()} />
          </View>
        )}

        {/* ═══════════ STEP: ACCESS ═══════════ */}
        {step === 'access' && (
          <View>
            <Syne size={24} style={{ color: t.text, marginBottom: 4 }}>Set the rules</Syne>
            <Sans size={13} color={t.textDim} style={{ marginBottom: 24 }}>Decide who gets in and how many seats you're opening.</Sans>

            <Label t={t}>Access Mode</Label>
            <View style={{ borderWidth: 1, borderColor: t.border, marginBottom: 20 }}>
              {([
                { key: 'public_open', label: 'Open', sub: 'Anyone can find and join instantly.' },
                { key: 'public_review', label: 'Host Approval', sub: 'Discoverable — host approves each request.' },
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

            <Label t={t}>Spots Available</Label>
            <View style={{ borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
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
                {form.capacity ? <Sans size={12} weight="700" color={t.accent}>{form.capacity} spots</Sans> : null}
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
            <View style={{ borderWidth: 1, borderColor: t.border, marginBottom: 16 }}>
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
      <View style={{ borderTopWidth: 1, borderTopColor: t.border, padding: 20, backgroundColor: t.bg }}>
        <NeoBtn full onPress={next} disabled={publishing || !!prompt.success}>
          {publishing ? 'Publishing…' : isLastStep
            ? (mustInvite && !hasInvites ? 'Select at least one person' : 'Go Live')
            : step === 'details' ? 'Set the Date'
            : step === 'when' ? 'Choose Access'
            : step === 'access' && showInviteBlock ? 'Invite Your People'
            : 'Go Live'}
        </NeoBtn>
      </View>

      <CustomPrompt visible={prompt.visible} title={prompt.title} message={prompt.message}
        primaryAction={prompt.success ? 'View Your Outing' : 'Got It'}
        secondaryAction={prompt.success ? 'Back' : undefined}
        onPrimary={() => { setPrompt(p => ({ ...p, visible: false })); if (prompt.success && prompt.outingId) {
          if (currentUserUid) navigation.replace('SharedItem', { kind: 'outing', id: prompt.outingId });
          else navigation.replace('OutingDetails', { outingId: prompt.outingId });
        } }}
        onSecondary={prompt.success ? () => { setPrompt(p => ({ ...p, visible: false })); navigation.goBack(); } : undefined}
        onClose={() => { setPrompt(p => ({ ...p, visible: false })); if (prompt.success) navigation.goBack(); }} />
    </View>
  );
}


