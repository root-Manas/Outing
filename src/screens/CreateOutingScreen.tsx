import React, { useMemo, useState } from 'react';
import { View, ScrollView, Text, TextInput, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { NeoBtn } from '../components/NeoBtn';
import { resolveActivityIds, useActivityCatalog } from '../services/activityService';
import { ActivityBubblePicker } from '../components/ActivityBubblePicker';
import { CustomPrompt } from '../components/CustomPrompt';
import { useAppStore } from '../store/appStore';
import { supabase } from '../services/supabaseClient';
import { usePeopleSearch } from '../services/usePeopleSearch';
import { Validation } from '../services/validation';

type AccessType = 'public_open' | 'public_review' | 'private';
type Step = 'details' | 'when' | 'access' | 'invite';

function pad(n: number) { return String(n).padStart(2, '0'); }
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function buildDays(year: number, month: number) {
  return Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => i + 1);
}

function fmtDate(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function fmtTime(d: Date) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function fmtDisplay(d: Date) { return `${MONTHS[d.getMonth()]} ${pad(d.getDate())}, ${d.getFullYear()}  ·  ${fmtTime(d)}`; }

function buildQuickPresets(now: Date): { key: string; label: string; sub: string; date: Date }[] {
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  if (tonight.getTime() <= now.getTime() + 15 * 60000) {
    const bumped = new Date(Math.ceil((now.getTime() + 30 * 60000) / 900000) * 900000);
    tonight.setTime(bumped.getTime());
  }

  const tmrw = new Date(now);
  tmrw.setDate(tmrw.getDate() + 1);
  tmrw.setHours(9, 0, 0, 0);

  const weekend = new Date(now);
  const dow = now.getDay();
  if (dow === 6 && now.getHours() < 11) {
    weekend.setHours(11, 0, 0, 0);
  } else if (dow === 6) {
    weekend.setDate(weekend.getDate() + 1);
    weekend.setHours(11, 0, 0, 0);
  } else if (dow === 0 && now.getHours() < 11) {
    weekend.setHours(11, 0, 0, 0);
  } else {
    const daysUntilSat = (6 - dow + 7) % 7 || 7;
    weekend.setDate(weekend.getDate() + daysUntilSat);
    weekend.setHours(11, 0, 0, 0);
  }

  return [
    { key: 'tonight', label: 'Tonight', sub: fmtTime(tonight), date: tonight },
    { key: 'tomorrow', label: 'Tomorrow', sub: fmtTime(tmrw), date: tmrw },
    { key: 'weekend', label: 'This Weekend', sub: `${MONTHS[weekend.getMonth()]} ${pad(weekend.getDate())}`, date: weekend },
  ];
}

function Label({ children, right, t }: { children: string; right?: string; t: any }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: sp.sm }}>
      <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 1.4, textTransform: 'uppercase' }}>{children}</Sans>
      {right ? <Sans size={10} weight="600" color={t.textDim}>{right}</Sans> : null}
    </View>
  );
}

function StepIndicator({ steps, current, t }: { steps: { key: Step; label: string }[]; current: Step; t: any }) {
  const currentIdx = steps.findIndex(s => s.key === current);
  return (
    <View style={{ paddingHorizontal: sp.lg, paddingVertical: sp.md, borderBottomWidth: 1, borderBottomColor: t.border, backgroundColor: t.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: sp.sm }}>
        <Sans size={10} weight="700" color={t.accent} style={{ letterSpacing: 1.4 }}>
          {`STEP 0${currentIdx + 1} / 0${steps.length}`}
        </Sans>
        <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}>
          {steps[currentIdx]?.label}
        </Sans>
      </View>
      <View style={{ flexDirection: 'row', gap: sp.xs + 2 }}>
        {steps.map((s, i) => {
          const isActive = i === currentIdx;
          const isDone = i < currentIdx;
          return (
            <View key={s.key} style={{ flex: 1, gap: sp.xs }}>
              <View style={{ height: 3, backgroundColor: isActive ? t.accent : isDone ? t.text : t.border }} />
              <Sans size={8} weight={isActive ? '700' : '500'} color={isActive ? t.text : isDone ? t.textSub : t.textDim} style={{ letterSpacing: 0.6 }}>
                {s.label.toUpperCase()}
              </Sans>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function DateTimeSelector({ date, onChange, t, minDate }: { date: Date; onChange: (d: Date) => void; t: any; minDate: Date }) {
  const now = minDate;
  const y = date.getFullYear(), mo = date.getMonth(), d = date.getDate(), h = date.getHours(), mi = date.getMinutes();
  const days = buildDays(y, mo);

  const [hourDraft, setHourDraft] = React.useState(pad(h));
  const [minuteDraft, setMinuteDraft] = React.useState(pad(mi));
  React.useEffect(() => setHourDraft(pad(h)), [h]);
  React.useEffect(() => setMinuteDraft(pad(mi)), [mi]);

  const maxDate = new Date(now); maxDate.setMonth(maxDate.getMonth() + 6);

  const isDisabledMonth = (monthIdx: number) => {
    const candidateYear = monthIdx < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
    const candidate = new Date(candidateYear, monthIdx, 1);
    return candidate < new Date(now.getFullYear(), now.getMonth(), 1) || candidate > maxDate;
  };
  const pastDay = (day: number) => {
    if (mo !== now.getMonth() || y !== now.getFullYear()) return false;
    return day < now.getDate();
  };
  const minHour = (y === now.getFullYear() && mo === now.getMonth() && d === now.getDate()) ? now.getHours() : 0;

  const set = (field: string, val: number) => {
    const next = new Date(date);
    if (field === 'mo') {
      const targetYear = val < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
      next.setFullYear(targetYear, val, Math.min(d, buildDays(targetYear, val).length));
    }
    if (field === 'd') next.setDate(val);
    if (field === 'h') next.setHours(val);
    if (field === 'mi') next.setMinutes(val);
    const earliest = new Date(Math.ceil((now.getTime() + 1) / 900000) * 900000);
    onChange(next <= now ? earliest : next);
  };

  const stepHour = (delta: number) => set('h', Math.min(23, Math.max(minHour, h + delta)));
  const stepMinute = (delta: number) => set('mi', mi + delta * 15);

  const cell = (active: boolean, disabled: boolean): any => ({
    paddingHorizontal: sp.sm + 4,
    paddingVertical: sp.sm,
    marginRight: sp.xs + 2,
    backgroundColor: active ? t.accent : t.bg,
    borderWidth: 1.5,
    borderColor: active ? t.accent : t.border,
    opacity: disabled ? 0.3 : 1,
  });

  const stepBtnStyle: any = {
    width: 34,
    height: 34,
    backgroundColor: t.surfaceHigh,
    borderWidth: 1,
    borderColor: t.borderHi,
    alignItems: 'center',
    justifyContent: 'center',
  };

  return (
    <View style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, padding: sp.md, gap: sp.md, marginBottom: sp.md }}>
      <View>
        <Label t={t}>Month</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {MONTHS.map((m, i) => (
            <Pressable key={m} onPress={() => !isDisabledMonth(i) && set('mo', i)} style={cell(mo === i, isDisabledMonth(i))}>
              <Sans size={11} weight="700" color={mo === i ? t.inv : t.textSub}>{m}</Sans>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View>
        <Label t={t}>Day</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {days.map((day) => (
            <Pressable key={day} onPress={() => !pastDay(day) && set('d', day)} style={cell(d === day, pastDay(day))}>
              <Sans size={11} weight="700" color={d === day ? t.inv : t.textSub}>{pad(day)}</Sans>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={{ flexDirection: 'row', gap: sp.sm }}>
        <View style={{ flex: 1, padding: sp.sm + 4, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, alignItems: 'center' }}>
          <Label t={t}>Hour</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp.sm + 2 }}>
            <Pressable onPress={() => stepHour(-1)} style={stepBtnStyle}>
              <Sans size={16} weight="700" color={t.text}>−</Sans>
            </Pressable>
            <TextInput value={hourDraft} onChangeText={v => { const d = v.replace(/\D/g, ''); setHourDraft(d === '' ? '' : String(Math.min(23, parseInt(d, 10)))); }}
              onBlur={() => { const n = parseInt(hourDraft.replace(/\D/g, ''), 10); const c = isNaN(n) ? h : Math.min(23, Math.max(minHour, n)); set('h', c); setHourDraft(pad(c)); }}
              keyboardType="numeric" maxLength={2} selectTextOnFocus
              style={{ fontSize: 22, fontFamily: 'Syne_0', fontWeight: '800', color: t.text, minWidth: 38, textAlign: 'center', borderBottomWidth: 1.5, borderBottomColor: t.accent }} />
            <Pressable onPress={() => stepHour(1)} style={stepBtnStyle}>
              <Sans size={16} weight="700" color={t.text}>+</Sans>
            </Pressable>
          </View>
        </View>
        <View style={{ flex: 1, padding: sp.sm + 4, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, alignItems: 'center' }}>
          <Label t={t}>Minute</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp.sm + 2 }}>
            <Pressable onPress={() => stepMinute(-1)} style={stepBtnStyle}>
              <Sans size={16} weight="700" color={t.text}>−</Sans>
            </Pressable>
            <TextInput value={minuteDraft} onChangeText={v => { const d = v.replace(/\D/g, ''); setMinuteDraft(d === '' ? '' : String(Math.min(59, parseInt(d, 10)))); }}
              onBlur={() => { const n = parseInt(minuteDraft.replace(/\D/g, ''), 10); const r = isNaN(n) ? mi : Math.round(Math.min(59, Math.max(0, n)) / 15) * 15; set('mi', r); setMinuteDraft(pad(r)); }}
              keyboardType="numeric" maxLength={2} selectTextOnFocus
              style={{ fontSize: 22, fontFamily: 'Syne_0', fontWeight: '800', color: t.text, minWidth: 38, textAlign: 'center', borderBottomWidth: 1.5, borderBottomColor: t.accent }} />
            <Pressable onPress={() => stepMinute(1)} style={stepBtnStyle}>
              <Sans size={16} weight="700" color={t.text}>+</Sans>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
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
      const max = new Date(); max.setMonth(max.getMonth() + 6);
      if (dateTime > max) return 'Max 6 months ahead.';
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
      const { data, error } = await supabase.rpc('create_outing_v1', {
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
      await syncBackendData({ force: true }).catch(() => undefined);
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
  const accessLabel = access === 'public_open' ? 'Open' : access === 'public_review' ? 'Host Approval' : 'Private';
  const quickPresets = buildQuickPresets(new Date());

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={back} title="New Outing" showNotification={false} />
      <StepIndicator steps={STEPS} current={step} t={t} />

      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}>

        {step === 'details' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: sp.xs }}>Craft your outing</Syne>
            <Sans size={13} color={t.textMute} style={{ marginBottom: sp.xl }}>Give it a name, pick the vibe, and drop a pin.</Sans>

            <Label t={t} right={`${form.title.length}/80`}>Title</Label>
            <TextInput
              placeholder="e.g. Sunday Morning Run" placeholderTextColor={t.textDim} value={form.title}
              onChangeText={title => setForm(p => ({ ...p, title: title.slice(0, 80) }))} maxLength={80}
              style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'Syne_0', fontSize: 16, marginBottom: sp.md }}
            />
            {form.title.length > 0 && !Validation.outingTitle(form.title).isValid && (
              <Sans size={11} color={t.danger} style={{ marginTop: -sp.sm, marginBottom: sp.md }}>{Validation.outingTitle(form.title).error}</Sans>
            )}

            <Label t={t}>Activity</Label>
            <Pressable
              onPress={() => setActivityPickerVisible(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: sp.sm + 4, padding: sp.md, backgroundColor: form.activity ? t.surfaceHigh : t.surface, borderWidth: 1.5, borderColor: form.activity ? t.accent : t.border, marginBottom: sp.md }}
            >
              {actObj ? (
                <View style={{ width: 38, height: 38, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 20 }}>{actObj.emoji}</Text>
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Sans size={14} weight="700" color={form.activity ? t.text : t.textDim}>{actObj?.label || 'Select Activity'}</Sans>
                <Sans size={11} color={t.textMute}>{form.activity ? 'Tap to switch activity' : 'Choose what you are doing'}</Sans>
              </View>
              <View style={{ paddingHorizontal: sp.sm + 2, paddingVertical: sp.xs + 1, backgroundColor: t.bg, borderWidth: 1, borderColor: form.activity ? t.accent : t.border }}>
                <Sans size={10} weight="700" color={form.activity ? t.accent : t.textMute}>CHANGE</Sans>
              </View>
            </Pressable>
            <ActivityBubblePicker modal visible={activityPickerVisible} onClose={() => setActivityPickerVisible(false)}
              selected={form.activity ? [form.activity] : []}
              onToggle={id => { setForm(p => ({ ...p, activity: p.activity === id ? '' : id })); setActivityPickerVisible(false); }}
              single title="Pick an Activity" showAddCustom />

            <Label t={t}>Location</Label>
            <TextInput
              placeholder="e.g. Pune Race Course" placeholderTextColor={t.textDim} value={form.location}
              onChangeText={location => setForm(p => ({ ...p, location: location.slice(0, 120) }))} maxLength={120}
              style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_1', marginBottom: sp.md }}
            />
            {form.location.length > 0 && form.location.trim().length < 2 && (
              <Sans size={11} color={t.danger} style={{ marginTop: -sp.sm, marginBottom: sp.md }}>Please enter a specific location.</Sans>
            )}

            <Label t={t} right={`${form.outingDetails.length}/500`}>Details (optional)</Label>
            <TextInput
              placeholder="What should people know?" placeholderTextColor={t.textDim} value={form.outingDetails}
              onChangeText={v => setForm(p => ({ ...p, outingDetails: v.slice(0, 500) }))} maxLength={500} multiline
              style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_1', minHeight: 88, textAlignVertical: 'top', marginBottom: sp.md }}
            />

            <Label t={t}>Group Chat Name</Label>
            <Sans size={11} color={t.textMute} style={{ marginBottom: sp.sm }}>Every outing auto-creates a group chat.</Sans>
            <TextInput
              placeholder={form.title ? `${form.title} Crew` : 'e.g. Sunday Chess Crew'} placeholderTextColor={t.textDim} value={form.groupName}
              onChangeText={v => setForm(p => ({ ...p, groupName: v.slice(0, 60) }))} maxLength={60}
              style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_1', marginBottom: sp.sm }}
            />
          </View>
        )}

        {step === 'when' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: sp.xs }}>Pick your moment</Syne>
            <Sans size={13} color={t.textMute} style={{ marginBottom: sp.xl }}>Schedule up to 6 months out. The best plans start here.</Sans>

            <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1.5, borderColor: t.borderHi, padding: sp.md, marginBottom: sp.md }}>
              <Sans size={10} weight="700" color={t.accent} style={{ letterSpacing: 1.4, marginBottom: sp.xs }}>SCHEDULED FOR</Sans>
              <Syne size={20} style={{ color: t.text }}>{fmtDisplay(dateTime)}</Syne>
            </View>

            <Label t={t}>Quick Presets</Label>
            <View style={{ flexDirection: 'row', gap: sp.sm, marginBottom: sp.md }}>
              {quickPresets.map(preset => {
                const active = fmtDate(dateTime) === fmtDate(preset.date);
                return (
                  <Pressable
                    key={preset.key}
                    onPress={() => setDateTime(new Date(preset.date))}
                    style={{
                      flex: 1,
                      paddingVertical: sp.sm + 2,
                      paddingHorizontal: sp.sm,
                      backgroundColor: active ? t.surfaceHigh : t.surface,
                      borderWidth: 1.5,
                      borderColor: active ? t.accent : t.border,
                    }}
                  >
                    <Sans size={12} weight="700" color={active ? t.accent : t.text} numberOfLines={1}>{preset.label}</Sans>
                    <Sans size={10} weight="500" color={active ? t.textSub : t.textDim} style={{ marginTop: 2 }}>{preset.sub}</Sans>
                  </Pressable>
                );
              })}
            </View>

            <DateTimeSelector date={dateTime} onChange={setDateTime} t={t} minDate={new Date()} />
          </View>
        )}

        {step === 'access' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: sp.xs }}>Set the rules</Syne>
            <Sans size={13} color={t.textMute} style={{ marginBottom: sp.xl }}>Decide who gets in and how many seats you're opening.</Sans>

            <Label t={t}>Access Mode</Label>
            <View style={{ gap: sp.sm, marginBottom: sp.xl }}>
              {([
                { key: 'public_open', label: 'Open', sub: 'Anyone can find and join instantly.' },
                { key: 'public_review', label: 'Host Approval', sub: 'Discoverable — host approves each request.' },
                { key: 'private', label: 'Private', sub: 'Not listed publicly. Invite only.' },
              ] as const).map((opt) => {
                const selected = access === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => { setAccess(opt.key); setSelectedGroupIds([]); setInvitedUsers([]); setUserSearch(''); }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      padding: sp.md,
                      borderWidth: 1.5,
                      borderColor: selected ? t.accent : t.border,
                      backgroundColor: selected ? t.surfaceHigh : t.surface,
                      gap: sp.md,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Sans size={14} weight="700" color={t.text}>{opt.label}</Sans>
                      <Sans size={11} color={t.textMute} style={{ marginTop: 2 }}>{opt.sub}</Sans>
                    </View>
                    <View style={{ width: 20, height: 20, borderWidth: 2, borderColor: selected ? t.accent : t.borderHi, backgroundColor: selected ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {selected ? <Text style={{ color: t.inv, fontSize: 11, fontWeight: '800' }}>✓</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Label t={t}>Spots Available</Label>
            <View style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, padding: sp.md, gap: sp.md, marginBottom: sp.md }}>
              <View style={{ flexDirection: 'row', gap: sp.sm }}>
                {[5, 10, 20, 50, 100].map((n) => {
                  const selected = form.capacity === String(n);
                  return (
                    <Pressable key={n} onPress={() => setForm(p => ({ ...p, capacity: String(n) }))}
                      style={{
                        flex: 1,
                        paddingVertical: sp.sm + 2,
                        alignItems: 'center',
                        backgroundColor: selected ? t.accent : t.bg,
                        borderWidth: 1.5,
                        borderColor: selected ? t.accent : t.border,
                      }}>
                      <Sans size={13} weight="700" color={selected ? t.inv : t.text}>{n}</Sans>
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: sp.md, gap: sp.sm }}>
                <Sans size={11} weight="600" color={t.textMute} style={{ paddingVertical: sp.sm + 2 }}>Custom:</Sans>
                <TextInput placeholder="e.g. 75" placeholderTextColor={t.textDim} keyboardType="numeric"
                  value={[5,10,20,50,100].map(String).includes(form.capacity) ? '' : form.capacity}
                  onChangeText={v => setForm(p => ({ ...p, capacity: v.replace(/\D/g, '') }))}
                  style={{ flex: 1, color: t.text, fontFamily: 'DMSans_1', fontSize: 14, paddingVertical: sp.sm }} />
                {form.capacity ? <Sans size={12} weight="700" color={t.accent}>{form.capacity} spots</Sans> : null}
              </View>
            </View>
            {validCapacity > 0 && !Validation.maxAttendees(validCapacity).isValid && (
              <Sans size={11} color={t.danger} style={{ marginBottom: sp.md }}>{Validation.maxAttendees(validCapacity).error}</Sans>
            )}
          </View>
        )}

        {step === 'invite' && (
          <View>
            <Syne size={26} style={{ color: t.text, marginBottom: sp.xs }}>Bring your people</Syne>
            <Sans size={13} color={t.textMute} style={{ marginBottom: sp.xl }}>
              {mustInvite ? 'Private outings need at least one invite to go live.' : 'Optional — send a heads-up to the right crowd.'}
            </Sans>

            {hasInvites ? (
              <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1.5, borderColor: t.accent, padding: sp.md, marginBottom: sp.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Sans size={13} weight="700" color={t.text}>{invitedUsers.length} people · {selectedGroupIds.length} groups selected</Sans>
                <Sans size={10} weight="700" color={t.accent}>READY</Sans>
              </View>
            ) : null}

            <Label t={t}>From Your Groups</Label>
            <View style={{ gap: sp.sm, marginBottom: sp.lg }}>
              {myGroups.length === 0 ? (
                <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: sp.md }}>
                  <Sans size={12} color={t.textDim}>No groups yet.</Sans>
                </View>
              ) : myGroups.map((g) => {
                const sel = selectedGroupIds.includes(g.id);
                return (
                  <Pressable key={g.id} onPress={() => toggleGroup(g.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', padding: sp.md, borderWidth: 1.5, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}>
                    <View style={{ flex: 1 }}>
                      <Sans size={13} weight="700" color={t.text}>{g.name}</Sans>
                      <Sans size={10} color={t.textMute}>{g.activity}</Sans>
                    </View>
                    <View style={{ width: 20, height: 20, borderWidth: 2, borderColor: sel ? t.accent : t.borderHi, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {sel ? <Text style={{ color: t.inv, fontSize: 11, fontWeight: '800' }}>✓</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Label t={t}>Individuals</Label>
            <TextInput placeholder="Search by name…" placeholderTextColor={t.textDim} value={userSearch} onChangeText={setUserSearch}
              style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.border, paddingHorizontal: sp.md, paddingVertical: sp.sm + 4, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 13, marginBottom: sp.sm }} />
            <View style={{ gap: sp.sm, marginBottom: sp.lg }}>
              {filteredPeople.length === 0 ? (
                <View style={{ backgroundColor: t.surface, borderWidth: 1.5, borderColor: mustInvite && !hasInvites ? t.accent : t.border, padding: sp.md }}>
                  <Sans size={12} color={t.textDim}>{peopleError || (peopleLoading ? 'Searching…' : userSearch.trim().length < 2 ? 'Enter at least two characters.' : 'No results.')}</Sans>
                </View>
              ) : filteredPeople.map((person) => {
                const sel = invitedUsers.includes(person.id);
                return (
                  <Pressable key={person.id} onPress={() => toggleUser(person.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: sp.md, paddingVertical: sp.sm + 4, borderWidth: 1.5, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}>
                    <View style={{ width: 32, height: 32, borderWidth: 1.5, borderColor: sel ? t.accent : t.borderHi, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg, marginRight: sp.sm + 4 }}>
                      <Sans size={11} weight="700" color={t.text}>{(person.name || person.username || '?').slice(0, 2).toUpperCase()}</Sans>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Sans size={13} weight="600" color={t.text}>{person.name || person.username || 'Member'}</Sans>
                      <Sans size={10} color={t.textDim}>{person.bio?.slice(0, 40)}{(person.bio?.length ?? 0) > 40 ? '…' : ''}</Sans>
                    </View>
                    <View style={{ width: 20, height: 20, borderWidth: 2, borderColor: sel ? t.accent : t.borderHi, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {sel ? <Text style={{ color: t.inv, fontSize: 11, fontWeight: '800' }}>✓</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ backgroundColor: t.surfaceHigh, borderWidth: 1.5, borderColor: t.borderHi, padding: sp.md, gap: sp.sm + 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Sans size={10} weight="700" color={t.accent} style={{ letterSpacing: 1.4 }}>OUTING PREVIEW</Sans>
                <View style={{ paddingHorizontal: sp.sm, paddingVertical: 2, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border }}>
                  <Sans size={10} weight="700" color={t.textSub}>{accessLabel.toUpperCase()}</Sans>
                </View>
              </View>
              <Syne size={17} style={{ color: t.text }} numberOfLines={2}>
                {`${actObj?.emoji ? `${actObj.emoji} ` : ''}${form.title.trim() || 'Untitled Outing'}`}
              </Syne>
              <View style={{ height: 1, backgroundColor: t.border }} />
              <View style={{ flexDirection: 'row', gap: sp.md }}>
                <View style={{ flex: 1 }}>
                  <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1 }}>WHEN</Sans>
                  <Sans size={12} weight="600" color={t.text} numberOfLines={1} style={{ marginTop: 2 }}>{fmtDisplay(dateTime)}</Sans>
                </View>
                <View style={{ minWidth: 72 }}>
                  <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1 }}>SPOTS</Sans>
                  <Sans size={12} weight="700" color={t.accent} style={{ marginTop: 2 }}>{`${validCapacity} spots`}</Sans>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: sp.md }}>
                <View style={{ flex: 1 }}>
                  <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1 }}>LOCATION</Sans>
                  <Sans size={12} weight="600" color={t.text} numberOfLines={1} style={{ marginTop: 2 }}>{form.location.trim() || 'TBD'}</Sans>
                </View>
                <View style={{ minWidth: 72 }}>
                  <Sans size={9} weight="700" color={t.textDim} style={{ letterSpacing: 1 }}>ACCESS</Sans>
                  <Sans size={12} weight="600" color={t.textSub} style={{ marginTop: 2 }}>{accessLabel}</Sans>
                </View>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderTopColor: t.border, padding: sp.lg, backgroundColor: t.bg }}>
        <NeoBtn full invert onPress={next} disabled={publishing || !!prompt.success}>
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
        onPrimary={() => { setPrompt(p => ({ ...p, visible: false })); if (prompt.success && prompt.outingId) navigation.replace('OutingDetails', { outingId: prompt.outingId }); }}
        onSecondary={prompt.success ? () => { setPrompt(p => ({ ...p, visible: false })); navigation.goBack(); } : undefined}
        onClose={() => { setPrompt(p => ({ ...p, visible: false })); if (prompt.success) navigation.goBack(); }} />
    </View>
  );
}
