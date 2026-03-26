import React, { useMemo, useState } from 'react';
import { View, ScrollView, Text, TextInput, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { NeoBtn } from '../components/NeoBtn';
import { sp } from '../theme/tokens';
import { ACTIVITIES, PEOPLE } from '../data/mock';
import { CustomPrompt } from '../components/CustomPrompt';
import { useAppStore } from '../store/appStore';

type AccessType = 'public_open' | 'public_review' | 'private';

// ─── Tiny inline date/time picker ────────────────────────────────────────────
function pad(n: number) { return String(n).padStart(2, '0'); }
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];



function buildDays(year: number, month: number) {
  return Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => i + 1);
}

interface DateTimeSelectorProps {
  date: Date;
  onChange: (d: Date) => void;
  colors: any;
  minDate: Date;
}
function DateTimeSelector({ date, onChange, colors: t, minDate }: DateTimeSelectorProps) {
  const now = minDate;
  const y  = date.getFullYear();
  const mo = date.getMonth();
  const d  = date.getDate();
  const h  = date.getHours();
  const mi = date.getMinutes();
  const days = buildDays(y, mo);

  // Draft states so the user can type freely; only commit on blur
  const [hourDraft, setHourDraft]     = React.useState<string>(pad(h));
  const [minuteDraft, setMinuteDraft] = React.useState<string>(pad(mi));

  // Keep draft in sync when +/- buttons update the parent date
  React.useEffect(() => { setHourDraft(pad(h)); }, [h]);
  React.useEffect(() => { setMinuteDraft(pad(mi)); }, [mi]);

  // helpers — derive the allowed window: [now .. now+6months]
  const maxDate = new Date(now);
  maxDate.setMonth(maxDate.getMonth() + 6);

  const isDisabledMonth = (monthIdx: number) => {
    // For a given month index, figure out which year it would land in
    const candidateYear = monthIdx < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
    const candidate = new Date(candidateYear, monthIdx, 1);
    return candidate < new Date(now.getFullYear(), now.getMonth(), 1) || candidate > maxDate;
  };
  const pastDay = (day: number) => {
    if (mo !== now.getMonth() || y !== now.getFullYear()) return false;
    return day < now.getDate();
  };
  const minHour = (y === now.getFullYear() && mo === now.getMonth() && d === now.getDate()) ? now.getHours() : 0;
  const minMinute = (h === now.getHours() && d === now.getDate() && mo === now.getMonth() && y === now.getFullYear()) ? Math.ceil(now.getMinutes() / 15) * 15 : 0;

  const set = (field: string, val: number) => {
    const next = new Date(date);
    if (field === 'mo') {
      // Auto-rollover year: if selected month is before current month, bump to next year
      const targetYear = val < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
      next.setFullYear(targetYear);
      next.setMonth(val);
      if (next.getDate() !== d) next.setDate(buildDays(targetYear, val).length);
    }
    if (field === 'd')  { next.setDate(val); }
    if (field === 'h')  { next.setHours(val); }
    if (field === 'mi') { next.setMinutes(val); }
    // clamp: never allow a past datetime
    if (next < now) {
      const clamped = new Date(now);
      clamped.setSeconds(0, 0);
      onChange(clamped);
    } else {
      onChange(next);
    }
  };

  const cellStyle = (active: boolean, disabled: boolean): any => ({
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginRight: 4,
    backgroundColor: active ? t.text : t.surface,
    borderWidth: 1,
    borderColor: active ? t.text : t.border,
    opacity: disabled ? 0.3 : 1,
  });
  const cellText = (active: boolean) => active ? t.bg : t.textDim;

  const stepHour = (delta: number) => {
    const next = Math.min(23, Math.max(minHour, h + delta));
    set('h', next);
  };
  const stepMinute = (delta: number) => {
    let next = mi + delta * 15;
    if (next > 45) { stepHour(1); next = 0; }
    else if (next < 0) { if (h > minHour) { stepHour(-1); next = 45; } else { next = minMinute; } }
    else if (next < minMinute) { next = minMinute; }
    set('mi', Math.round(next / 15) * 15);
  };

  return (
    <View style={{ borderWidth: 2, borderColor: t.border, marginBottom: 12 }}>
      {/* Month row */}
      <View style={{ borderBottomWidth: 1, borderBottomColor: t.border, padding: 8 }}>
        <Sans size={9} color={t.textDim} style={{ marginBottom: 6, letterSpacing: 1 }}>MONTH</Sans>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {MONTHS.map((m, i) => {
            const disabled = isDisabledMonth(i);
            return (
              <Pressable key={m} onPress={() => !disabled && set('mo', i)} style={cellStyle(mo === i, disabled)}>
                <Sans size={11} weight="700" color={cellText(mo === i)}>{m}</Sans>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {/* Day row */}
      <View style={{ borderBottomWidth: 1, borderBottomColor: t.border, padding: 8 }}>
        <Sans size={9} color={t.textDim} style={{ marginBottom: 6, letterSpacing: 1 }}>DAY</Sans>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {days.map((day) => {
            const disabled = pastDay(day);
            return (
              <Pressable key={day} onPress={() => !disabled && set('d', day)} style={cellStyle(d === day, disabled)}>
                <Sans size={11} weight="700" color={cellText(d === day)}>{pad(day)}</Sans>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {/* Hour + Minute counters */}
      <View style={{ flexDirection: 'row' }}>
        {/* HOUR */}
        <View style={{ flex: 1, padding: 10, borderRightWidth: 1, borderRightColor: t.border, alignItems: 'center' }}>
          <Sans size={9} color={t.textDim} style={{ letterSpacing: 1, marginBottom: 8 }}>HOUR</Sans>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Pressable onPress={() => stepHour(-1)} style={{ width: 32, height: 32, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}>
              <Sans size={16} weight="700" color={t.text}>−</Sans>
            </Pressable>
            <TextInput
              value={hourDraft}
              onChangeText={(v) => {
                const digits = v.replace(/\D/g, '');
                if (digits === '') { setHourDraft(''); return; }
                const n = Math.min(23, parseInt(digits, 10));
                setHourDraft(String(n));
              }}
              onBlur={() => {
                const n = parseInt(hourDraft.replace(/\D/g, ''), 10);
                const clamped = isNaN(n) ? h : Math.min(23, Math.max(minHour, n));
                set('h', clamped);
                setHourDraft(pad(clamped));
              }}
              keyboardType="numeric"
              maxLength={2}
              selectTextOnFocus
              style={{ fontSize: 22, fontFamily: 'Syne_800ExtraBold', color: t.text, minWidth: 36, textAlign: 'center', borderBottomWidth: 1, borderBottomColor: t.border, paddingVertical: 2 }}
            />
            <Pressable onPress={() => stepHour(1)} style={{ width: 32, height: 32, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}>
              <Sans size={16} weight="700" color={t.text}>+</Sans>
            </Pressable>
          </View>
        </View>
        {/* MINUTE */}
        <View style={{ flex: 1, padding: 10, alignItems: 'center' }}>
          <Sans size={9} color={t.textDim} style={{ letterSpacing: 1, marginBottom: 8 }}>MINUTE</Sans>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Pressable onPress={() => stepMinute(-1)} style={{ width: 32, height: 32, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}>
              <Sans size={16} weight="700" color={t.text}>−</Sans>
            </Pressable>
            <TextInput
              value={minuteDraft}
              onChangeText={(v) => {
                const digits = v.replace(/\D/g, '');
                if (digits === '') { setMinuteDraft(''); return; }
                const n = Math.min(59, parseInt(digits, 10));
                setMinuteDraft(String(n));
              }}
              onBlur={() => {
                const n = parseInt(minuteDraft.replace(/\D/g, ''), 10);
                const rounded = isNaN(n) ? mi : Math.round(Math.min(59, Math.max(0, n)) / 15) * 15;
                set('mi', rounded);
                setMinuteDraft(pad(rounded));
              }}
              keyboardType="numeric"
              maxLength={2}
              selectTextOnFocus
              style={{ fontSize: 22, fontFamily: 'Syne_800ExtraBold', color: t.text, minWidth: 36, textAlign: 'center', borderBottomWidth: 1, borderBottomColor: t.border, paddingVertical: 2 }}
            />
            <Pressable onPress={() => stepMinute(1)} style={{ width: 32, height: 32, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}>
              <Sans size={16} weight="700" color={t.text}>+</Sans>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function fmtDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}
function fmtTime(d: Date) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDisplay(d: Date) {
  return `${MONTHS[d.getMonth()]} ${pad(d.getDate())}, ${d.getFullYear()}  ·  ${fmtTime(d)}`;
}

// ─── Main Screen ─────────────────────────────────────────────────────────────
export function CreateOutingScreen({ navigation }: any) {
  const { t } = useTheme();
  const groups       = useAppStore((s) => s.groups);
  const groupMembers = useAppStore((s) => s.groupMembers);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const follows      = useAppStore((s) => s.follows);
  const createOuting = useAppStore((s) => s.createOuting);

  // friends = people the current user follows
  const friends = useMemo(() => PEOPLE.filter((p) => follows.includes(p.id)), [follows]);
  const allPeople = PEOPLE.filter((p) => p.id !== currentUserId);

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);

  const [form, setForm] = useState({ title: '', activity: 'coffee', groupName: '', location: '', outingDetails: '', capacity: '20' });
  const [dateTime, setDateTime] = useState<Date>(tomorrow);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [access, setAccess] = useState<AccessType>('public_open');

  // Multi-select groups
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const toggleGroup = (id: number) => setSelectedGroupIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);

  // Multi-select individuals (friends + search)
  const [invitedUsers, setInvitedUsers] = useState<number[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const toggleUser = (id: number) => setInvitedUsers((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);

  const filteredPeople = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return q ? allPeople.filter((p) => p.name.toLowerCase().includes(q)) : friends;
  }, [userSearch, allPeople, friends]);

  // All invited ids: from selected groups + individually selected
  const groupMemberInviteIds = useMemo(() => {
    const ids = new Set<number>();
    selectedGroupIds.forEach((gId) => (groupMembers[gId] || []).forEach((uid) => { if (uid !== currentUserId) ids.add(uid); }));
    return [...ids];
  }, [selectedGroupIds, groupMembers, currentUserId]);

  const allInviteIds = useMemo(() => {
    return [...new Set([...groupMemberInviteIds, ...invitedUsers])];
  }, [groupMemberInviteIds, invitedUsers]);

  const validCapacity = useMemo(() => {
    const n = parseInt(form.capacity, 10);
    return Number.isNaN(n) ? 0 : n;
  }, [form.capacity]);

  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string; success?: boolean; outingId?: number }>({ visible: false, title: '', message: '' });

  const showInviteBlock = access === 'public_review' || access === 'private';
  const mustInvite = access === 'private';
  const submit = () => {
    if (!form.title.trim()) {
      setPrompt({ visible: true, title: 'Title required', message: 'Give your outing a name.' });
      return;
    }
    if (form.title.trim().length < 3) {
      setPrompt({ visible: true, title: 'Title too short', message: 'Use at least 3 characters for the title.' });
      return;
    }
    if (!form.location.trim()) {
      setPrompt({ visible: true, title: 'Location required', message: 'Add a location so people know where to go.' });
      return;
    }
    if (validCapacity < 2) {
      setPrompt({ visible: true, title: 'Spots too low', message: 'Set at least 2 spots.' });
      return;
    }

    const submitNow = new Date();
    submitNow.setSeconds(0, 0);
    if (dateTime <= submitNow) {
      setPrompt({ visible: true, title: 'Date in the past', message: 'Outings must be scheduled for a future date and time.' });
      return;
    }
    const submitMax = new Date();
    submitMax.setMonth(submitMax.getMonth() + 6);
    if (dateTime > submitMax) {
      setPrompt({ visible: true, title: 'Too far ahead', message: 'Outings can only be scheduled up to 6 months in advance.' });
      return;
    }
    if (mustInvite && allInviteIds.length === 0) {
      setPrompt({ visible: true, title: 'Invite required', message: 'Private outings require at least one invitee.' });
      return;
    }

    const { outingId } = createOuting({
      title: form.title.trim(),
      activity: form.activity,
      date: fmtDate(dateTime),
      time: fmtTime(dateTime),
      location: form.location.trim(),
      outingDetails: form.outingDetails.trim() || 'Details will be shared shortly.',
      visibility: access === 'private' ? 'private' : 'public',
      joinMode: access === 'public_open' ? 'instant' : 'host_review',
      max: validCapacity,
      newGroupName: form.groupName.trim() || `${form.title.trim()} Crew`,
      invitedUserIds: access === 'public_open' ? [] : allInviteIds,
    });

    const inviteNote = allInviteIds.length > 0 ? ` ${allInviteIds.length} invite(s) sent.` : '';
    const msg = access === 'public_open'
      ? 'Live — anyone can spot it and RSVP on the spot.'
      : access === 'public_review'
        ? `Discoverable, host-approved access.${inviteNote}`
        : `Hidden from the feed — invite-only.${inviteNote}`;

    setPrompt({ visible: true, title: 'Outing created', message: msg, success: true, outingId });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="New Outing" showNotification={false} />

      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}>

        {/* ── ESSENTIALS ── */}
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>DETAILS</Syne>
        <TextInput
          placeholder="What's the plan?"
          placeholderTextColor={t.textDim}
          value={form.title}
          onChangeText={(title) => setForm((p) => ({ ...p, title: title.slice(0, 80) }))}
          maxLength={80}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'Syne_800ExtraBold', fontSize: 15, marginBottom: 8 }}
        />
        <TextInput
          placeholder="Location"
          placeholderTextColor={t.textDim}
          value={form.location}
          onChangeText={(location) => setForm((p) => ({ ...p, location: location.slice(0, 120) }))}
          maxLength={120}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', marginBottom: 8 }}
        />
        <TextInput
          placeholder="More details (optional)"
          placeholderTextColor={t.textDim}
          value={form.outingDetails}
          onChangeText={(outingDetails) => setForm((p) => ({ ...p, outingDetails: outingDetails.slice(0, 500) }))}
          maxLength={500}
          multiline
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', minHeight: 72, textAlignVertical: 'top', marginBottom: sp.lg }}
        />

        {/* ── DATE & TIME ── */}
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>WHEN</Syne>
        <Pressable
          onPress={() => setShowDatePicker((p) => !p)}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: showDatePicker ? t.accent : t.border, padding: sp.md, marginBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Sans size={13} color={t.text}>{fmtDisplay(dateTime)}</Sans>
          <Sans size={11} color={t.textDim}>{showDatePicker ? 'Done ▲' : 'Change ▼'}</Sans>
        </Pressable>
        {showDatePicker && (
          <DateTimeSelector date={dateTime} onChange={setDateTime} colors={t} minDate={new Date()} />
        )}
        <View style={{ marginBottom: sp.lg }} />

        {/* ── ACTIVITY ── */}
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>ACTIVITY</Syne>
        <View style={{ borderWidth: 2, borderColor: t.border, flexDirection: 'row', flexWrap: 'wrap', marginBottom: sp.lg }}>
          {ACTIVITIES.map((a, i) => {
            const sel = form.activity === a.id;
            return (
              <Pressable
                key={a.id}
                onPress={() => setForm((p) => ({ ...p, activity: a.id }))}
                style={{ width: '25%', paddingVertical: 10, alignItems: 'center', backgroundColor: sel ? t.text : t.surface, borderRightWidth: i % 4 !== 3 ? 1 : 0, borderBottomWidth: i < 8 ? 1 : 0, borderColor: t.border }}
              >
                <Text style={{ fontSize: 20, marginBottom: 2 }}>{a.emoji}</Text>
                <Sans size={9} weight="700" color={sel ? t.bg : t.textSub}>{a.label}</Sans>
              </Pressable>
            );
          })}
        </View>

        {/* ── ACCESS ── */}
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>ACCESS</Syne>
        <View style={{ borderWidth: 2, borderColor: t.border, marginBottom: sp.lg }}>
          {([
            { key: 'public_open',   label: 'Open',           sub: 'Anyone can find and join instantly.' },
            { key: 'public_review', label: 'Host Approval',   sub: 'Discoverable — host approves each request.' },
            { key: 'private',       label: 'Private',          sub: 'Not listed publicly. Join by invite only.' },
          ] as const).map((opt, i, arr) => (
            <Pressable
              key={opt.key}
              onPress={() => { setAccess(opt.key); setSelectedGroupIds([]); setInvitedUsers([]); setUserSearch(''); }}
              style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: access === opt.key ? t.surfaceHigh : t.surface }}
            >
              <View style={{ flex: 1 }}>
                <Sans size={13} weight="700" color={t.text}>{opt.label}</Sans>
                <Sans size={11} color={t.textDim}>{opt.sub}</Sans>
              </View>
              <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: access === opt.key ? t.accent : t.border, backgroundColor: access === opt.key ? t.accent : 'transparent' }} />
            </Pressable>
          ))}
        </View>

        {/* ── SPOTS ── */}
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>SPOTS AVAILABLE</Syne>
        <View style={{ borderWidth: 2, borderColor: t.border, marginBottom: sp.lg }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {[5, 10, 20, 50, 100].map((n, i, arr) => (
              <Pressable
                key={n}
                onPress={() => setForm((p) => ({ ...p, capacity: String(n) }))}
                style={{ flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: form.capacity === String(n) ? t.text : t.surface, borderRightWidth: i < arr.length - 1 ? 1 : 0, borderRightColor: t.border }}
              >
                <Sans size={13} weight="700" color={form.capacity === String(n) ? t.bg : t.text}>{n}</Sans>
              </Pressable>
            ))}
          </View>
          <View style={{ borderTopWidth: 1, borderTopColor: t.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: sp.md, gap: 8 }}>
            <Sans size={11} color={t.textDim} style={{ paddingVertical: 10 }}>or enter custom:</Sans>
            <TextInput
              placeholder="e.g. 75"
              placeholderTextColor={t.textDim}
              keyboardType="numeric"
              value={[5,10,20,50,100].map(String).includes(form.capacity) ? '' : form.capacity}
              onChangeText={(v) => { const digits = v.replace(/\D/g, ''); setForm((p) => ({ ...p, capacity: digits })); }}
              style={{ flex: 1, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 14, paddingVertical: 8 }}
            />
            {form.capacity ? <Sans size={12} color={t.accent} weight="700">{form.capacity} spots</Sans> : null}
          </View>
        </View>

        {/* ── GROUP CHAT NAME ── */}
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 4 }}>GROUP CHAT</Syne>
        <Sans size={11} color={t.textDim} style={{ marginBottom: 8 }}>Every outing has its own group chat. Name it or leave blank to auto-generate.</Sans>
        <TextInput
          placeholder={form.title ? `${form.title} Crew` : 'e.g. Sunday Chess Crew'}
          placeholderTextColor={t.textDim}
          value={form.groupName}
          onChangeText={(groupName) => setForm((p) => ({ ...p, groupName: groupName.slice(0, 60) }))}
          maxLength={60}
          style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', marginBottom: sp.lg }}
        />

        {/* ── INVITE BLOCK (Public Approval + Private) ── */}
        {showInviteBlock && (
          <View style={{ marginBottom: sp.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
              <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5 }}>
                {mustInvite ? 'INVITEES *' : 'INVITEES (OPTIONAL)'}
              </Syne>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {groupMemberInviteIds.length > 0 && (
                  <Sans size={10} color={t.textDim}>{groupMemberInviteIds.length} from groups</Sans>
                )}
                {groupMemberInviteIds.length > 0 && invitedUsers.length > 0 && (
                  <Sans size={10} color={t.textDim}>+</Sans>
                )}
                {invitedUsers.length > 0 && (
                  <Sans size={10} color={t.textDim}>{invitedUsers.length} individuals</Sans>
                )}
                {allInviteIds.length > 0 && (
                  <View style={{ backgroundColor: t.accent, paddingHorizontal: 6, paddingVertical: 1 }}>
                    <Sans size={10} weight="700" color="#fff">{allInviteIds.length} total</Sans>
                  </View>
                )}
              </View>
            </View>
            <Sans size={11} color={t.textDim} style={{ marginBottom: 10 }}>
              {mustInvite
                ? 'At least one person required. Invites are sent — nobody is auto-added.'
                : 'Optional. All invitees receive a notification — they can choose to join.'}
            </Sans>

            {/* Multi-select Groups */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Sans size={10} color={t.textDim} style={{ letterSpacing: 1 }}>FROM YOUR GROUPS</Sans>
              {groups.length > 0 && (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Pressable onPress={() => setSelectedGroupIds(groups.map((g) => g.id))}>
                    <Sans size={10} color={t.accent} weight="700">SELECT ALL</Sans>
                  </Pressable>
                  <Pressable onPress={() => setSelectedGroupIds([])}>
                    <Sans size={10} color={t.textDim} weight="700">CLEAR</Sans>
                  </Pressable>
                </View>
              )}
            </View>
            <View style={{ borderWidth: 2, borderColor: t.border, marginBottom: 10 }}>
              {groups.length === 0 && (
                <View style={{ padding: sp.md }}>
                  <Sans size={12} color={t.textDim}>No groups yet.</Sans>
                </View>
              )}
              {groups.map((g, i) => {
                const sel = selectedGroupIds.includes(g.id);
                const memberCount = (groupMembers[g.id] || []).filter((uid) => uid !== currentUserId).length;
                return (
                  <Pressable
                    key={g.id}
                    onPress={() => toggleGroup(g.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: i < groups.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}
                  >
                    <View style={{ flex: 1 }}>
                      <Sans size={13} color={t.text} weight="700">{g.name}</Sans>
                      <Sans size={10} color={t.textDim}>{memberCount} invitable members · {g.activity}</Sans>
                    </View>
                    <View style={{ width: 18, height: 18, borderWidth: 2, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {sel && <Text style={{ color: '#fff', fontSize: 10 }}>✓</Text>}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Individual search */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Sans size={10} color={t.textDim} style={{ letterSpacing: 1 }}>INDIVIDUALS</Sans>
              {filteredPeople.length > 0 && (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Pressable onPress={() => setInvitedUsers((prev) => [...new Set([...prev, ...filteredPeople.map((p) => p.id)])])}>
                    <Sans size={10} color={t.accent} weight="700">SELECT ALL</Sans>
                  </Pressable>
                  <Pressable onPress={() => setInvitedUsers([])}>
                    <Sans size={10} color={t.textDim} weight="700">CLEAR</Sans>
                  </Pressable>
                </View>
              )}
            </View>
            <TextInput
              placeholder={userSearch === '' && friends.length > 0 ? `Showing ${friends.length} friends — search to see all` : 'Search by name…'}
              placeholderTextColor={t.textDim}
              value={userSearch}
              onChangeText={setUserSearch}
              style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, paddingHorizontal: sp.md, paddingVertical: 10, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 13, marginBottom: 6 }}
            />
            <View style={{ borderWidth: 2, borderColor: mustInvite && invitedUsers.length === 0 && allInviteIds.length === 0 ? t.accent : t.border }}>
              {filteredPeople.length === 0 && (
                <View style={{ padding: sp.md }}>
                  <Sans size={12} color={t.textDim}>No results.</Sans>
                </View>
              )}
              {filteredPeople.map((person, i) => {
                const sel = invitedUsers.includes(person.id);
                return (
                  <Pressable
                    key={person.id}
                    onPress={() => toggleUser(person.id)}
                    style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: sp.md, paddingVertical: 11, borderBottomWidth: i < filteredPeople.length - 1 ? 1 : 0, borderBottomColor: t.border, backgroundColor: sel ? t.surfaceHigh : t.surface }}
                  >
                    <View style={{ width: 30, height: 30, borderWidth: 2, borderColor: sel ? t.accent : t.border, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg, marginRight: 10 }}>
                      <Sans size={12} weight="700">{person.avatar}</Sans>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Sans size={13} color={t.text}>{person.name}</Sans>
                      <Sans size={10} color={t.textDim}>{person.bio?.slice(0, 40)}{(person.bio?.length ?? 0) > 40 ? '…' : ''}</Sans>
                    </View>
                    <View style={{ width: 18, height: 18, borderWidth: 2, borderColor: sel ? t.accent : t.border, backgroundColor: sel ? t.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {sel && <Text style={{ color: '#fff', fontSize: 10 }}>✓</Text>}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <NeoBtn full onPress={submit}>
          {mustInvite && allInviteIds.length === 0 ? 'Add at least 1 invitee' : 'Publish Outing'}
        </NeoBtn>
      </ScrollView>

      <CustomPrompt
        visible={prompt.visible}
        title={prompt.title}
        message={prompt.message}
        primaryAction={prompt.success ? 'View Outing' : 'OK'}
        secondaryAction={prompt.success ? 'Back' : undefined}
        onPrimary={() => {
          setPrompt((p) => ({ ...p, visible: false }));
          if (prompt.success && prompt.outingId) navigation.navigate('OutingDetails', { outingId: prompt.outingId });
        }}
        onSecondary={prompt.success ? () => { setPrompt((p) => ({ ...p, visible: false })); navigation.goBack(); } : undefined}
        onClose={() => setPrompt((p) => ({ ...p, visible: false }))}
      />
    </View>
  );
}
