import { useActivityCatalog } from '../services/activityService';
import React, { useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { MONTH_SHORT } from '../data/catalog';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { useOutingInvitations } from '../services/outingAttendance';
import { useOutingClock } from '../services/useOutingClock';
import { PlaceLink } from '../components/PlaceLink';
import { useAppStore, Outing } from '../store/appStore';

type Tab = 'Upcoming' | 'Invited' | 'Pending' | 'Hosted' | 'Past';
const TABS: Tab[] = ['Upcoming', 'Invited', 'Pending', 'Hosted', 'Past'];

function OutingRow({ outing, onPress, t }: { outing: Outing; onPress: () => void; t: any }) {
  const activityCatalog = useActivityCatalog();
  const activityObj = activityCatalog.find((a) => a.id === outing.activity);
  let mth = '';
  let dt = 0;
  try {
    const d = new Date(`${outing.date}T${outing.time}`);
    if (!isNaN(d.getTime())) {
      mth = MONTH_SHORT[d.getMonth()] || '';
      dt = d.getDate();
    }
  } catch {}

  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: t.border,
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          backgroundColor: t.surface,
          borderWidth: 1,
          borderColor: t.border,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 12,
        }}
      >
        <Text style={{ fontSize: 22 }}>{activityObj?.emoji || '📍'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Syne size={14} style={{ color: t.text, marginBottom: 2 }} numberOfLines={1}>
          {outing.title}
        </Syne>
        <PlaceLink value={outing.location} size={12} color={t.textSub} />
        <Sans size={12} color={t.textDim}>
          {mth} {dt || ''} · {outing.time}
        </Sans>
      </View>
      <View style={{ width: 8, height: 8, borderRightWidth: 2, borderBottomWidth: 2, borderColor: t.textDim, transform: [{ rotate: '-45deg' }] }} />
    </Pressable>
  );
}

function EmptyState({ tab, t }: { tab: Tab; t: any }) {
  const messages: Record<Tab, { emoji: string; title: string; sub: string }> = {
    Upcoming: { emoji: '📅', title: 'No upcoming outings', sub: 'Browse outings and RSVP to get started.' },
    Invited: { emoji: '✉️', title: 'No outing invitations', sub: 'Invitations from hosts will appear here.' },
    Pending: { emoji: '⏳', title: 'No pending requests', sub: 'When you request to join a host-approved outing, it will appear here.' },
    Hosted: { emoji: '🎤', title: 'You haven\'t hosted yet', sub: 'Create your first outing and rally your crew.' },
    Past: { emoji: '🕰️', title: 'No past outings', sub: 'Outings you\'ve attended will show up here.' },
  };
  const m = messages[tab];
  return (
    <View style={{ alignItems: 'center', paddingVertical: 60, paddingHorizontal: 40 }}>
      <Text style={{ fontSize: 40, marginBottom: 12 }}>{m.emoji}</Text>
      <Syne size={18} style={{ color: t.text, marginBottom: 6 }}>{m.title}</Syne>
      <Sans size={13} color={t.textDim} style={{ textAlign: 'center' }}>{m.sub}</Sans>
    </View>
  );
}

export function MyOutingsScreen({ navigation }: any) {
  const { t } = useTheme();
  const [activeTab, setActiveTab] = useState<Tab>('Upcoming');

  // Pull raw data and compute in-component to avoid selector crash
  const outingsRaw = useAppStore((s) => s.outings);
  useActivityCatalog(outingsRaw.map(item => item.activity));
  const participants = useAppStore((s) => s.outingParticipants);
  const currentUserId = useAppStore((s) => s.currentUserId);

  const now = useOutingClock();
  const invitations = useOutingInvitations();

  const data = useMemo(() => {
    const upcoming: Outing[] = [];
    const invited: Outing[] = [];
    const pending: Outing[] = [];
    const hosted: Outing[] = [];
    const past: Outing[] = [];

    for (const o of outingsRaw) {
      const status = participants[o.id]?.[currentUserId];

      // Hosted
      if (o.createdBy === currentUserId) {
        hosted.push(o);
      }

      if (invitations.has(o.id) || status === 'invited') {
        if (new Date(`${o.date}T${o.time}`).getTime() >= now) invited.push(o);
        continue;
      }

      // Upcoming
      if (status === 'confirmed') {
        try {
          if (new Date(`${o.date}T${o.time}`).getTime() >= now) upcoming.push(o);
          else past.push(o);
        } catch {
          upcoming.push(o);
        }
      }

      // Pending
      if (status === 'pending') {
        pending.push(o);
      }

      // Past (attended/missed)
      if (status === 'attended' || status === 'missed' || status === 'cancelled') {
        if (!past.includes(o)) past.push(o);
      }
    }

    return { Upcoming: upcoming, Invited: invited, Pending: pending, Hosted: hosted, Past: past };
  }, [outingsRaw, participants, currentUserId, now, invitations]);

  const list = data[activeTab];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="My Outings" showNotification={false} />

      {/* Tab Switcher */}
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: t.border }}>
        {TABS.map((tab) => {
          const isActive = tab === activeTab;
          const count = data[tab].length;
          return (
            <Pressable
              key={tab}
              onPress={() => setActiveTab(tab)}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderBottomWidth: 2, borderBottomColor: isActive ? t.text : 'transparent' }}
            >
              <Sans size={12} weight={isActive ? '700' : '500'} color={isActive ? t.text : t.textDim}>
                {tab}{count > 0 ? ` (${count})` : ''}
              </Sans>
            </Pressable>
          );
        })}
      </View>

      {/* Content */}
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        {list.length === 0 ? (
          <EmptyState tab={activeTab} t={t} />
        ) : (
          list.map((outing) => (
            <OutingRow
              key={outing.id}
              outing={outing}
              t={t}
              onPress={() => navigation.navigate('OutingDetails', { outingId: outing.id })}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}


