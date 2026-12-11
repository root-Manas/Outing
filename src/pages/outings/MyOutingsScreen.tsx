import { socialProofLabel, useOutingSocialProof, useProofViewport } from '../../features/outings/useOutingSocialProof.ts';
import { outingStart } from '../../features/outings/outingSchedule.ts';
import { useActivityCatalog } from '../../features/activities/activityService.ts';
import React, { useMemo, useState } from 'react';
import { View, FlatList, Pressable, Text } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { MONTH_SHORT } from '../../lib/catalog.ts';
import { Header } from '../../components/Header.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { useOutingInvitations } from '../../features/outings/outingAttendance.ts';
import { useOutingClock } from '../../features/outings/useOutingClock.ts';
import { PlaceLink } from '../../components/PlaceLink.tsx';
import { useAppStore, Outing } from '../../store/appStore.ts';

type Tab = 'Upcoming' | 'Invited' | 'Pending' | 'Hosted' | 'Past';
const TABS: Tab[] = ['Upcoming', 'Invited', 'Pending', 'Hosted', 'Past'];

function OutingRow({ outing, onPress, t, count }: { count?: number; outing: Outing; onPress: () => void; t: any }) {
  const activityCatalog = useActivityCatalog();
  const activityObj = activityCatalog.find((a) => a.id === outing.activity);
  let mth = '';
  let dt = 0;
  try {
    const d = outingStart(outing);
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
        {!!count && <Sans size={12} color={t.textSub}>{socialProofLabel(count)}</Sans>}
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

  const outingsRaw = useAppStore((s) => s.outings);
  useActivityCatalog(outingsRaw.map(item => item.activity));
  const participants = useAppStore((s) => s.outingParticipants);
  const currentUserId = useAppStore((s) => s.currentUserId);

  const owner = useAppStore(s => s.session?.user?.id);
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

      const future = outingStart(o).getTime() >= now;
      const isHost = o.hostUserId ? o.hostUserId === owner : o.createdBy === currentUserId;
      if (isHost) hosted.push(o);

      if (status === 'confirmed' || isHost) {
        (future ? upcoming : past).push(o);
      } else if (future && (status === 'invited' || (!status && invitations.has(o.id)))) {
        invited.push(o);
      } else if (future && status === 'pending') {
        pending.push(o);
      } else if (!future && (status === 'attended' || status === 'missed' || status === 'cancelled')) {
        past.push(o);
      }
    }

    return { Upcoming: upcoming, Invited: invited, Pending: pending, Hosted: hosted, Past: past };
  }, [outingsRaw, participants, currentUserId, owner, now, invitations]);

  const list = data[activeTab];
  const viewport = useProofViewport(list.map(o => o.id));
  const counts = useOutingSocialProof(owner, viewport.ids);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="My Outings" showNotification={false} />

      <View style={{ flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: t.borderHi }}>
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

      <FlatList data={list} keyExtractor={item => String(item.id)}
        onViewableItemsChanged={viewport.onViewableItemsChanged}
        contentContainerStyle={{ paddingBottom: 100 }}
        ListEmptyComponent={<EmptyState tab={activeTab} t={t} />}
        renderItem={({item}) => <OutingRow outing={item} count={counts.get(item.id)} t={t}
          onPress={() => navigation.navigate('OutingDetails', {outingId: item.id})} />}
      />
    </View>
  );
}


