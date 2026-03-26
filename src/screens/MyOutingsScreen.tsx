import React, { useState } from 'react';
import { View, ScrollView, Pressable, Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { ACTIVITIES, MONTH_SHORT } from '../data/mock';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { useAppStore, Outing } from '../store/appStore';

type Tab = 'Upcoming' | 'Pending' | 'Hosted' | 'Past';
const TABS: Tab[] = ['Upcoming', 'Pending', 'Hosted', 'Past'];

function OutingRow({ outing, onPress }: { outing: Outing; onPress: () => void }) {
  const { t } = useTheme();
  const activityObj = ACTIVITIES.find((a) => a.id === outing.activity);
  const d = new Date(outing.date);
  const mth = MONTH_SHORT[d.getMonth()];
  const dt = d.getDate();

  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: sp.lg,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: t.border,
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderWidth: 2,
          borderColor: t.border,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: sp.md,
          backgroundColor: t.surfaceHigh,
        }}
      >
        <Text style={{ fontSize: 22 }}>{activityObj?.emoji || '📍'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Syne size={15} style={{ color: t.text, marginBottom: 2 }} numberOfLines={1}>
          {outing.title}
        </Syne>
        <Sans size={12} color={t.textDim}>
          {outing.location} · {mth} {dt} · {outing.time}
        </Sans>
      </View>
      <Text style={{ color: t.textMute, fontSize: 17 }}>›</Text>
    </Pressable>
  );
}

function EmptyState({ tab }: { tab: Tab }) {
  const { t } = useTheme();
  const messages: Record<Tab, { emoji: string; title: string; sub: string }> = {
    Upcoming: { emoji: '📅', title: 'No upcoming outings', sub: 'Browse outings and RSVP to get started.' },
    Pending: { emoji: '⏳', title: 'No pending requests', sub: 'When you request to join a host-approved outing, it will appear here.' },
    Hosted: { emoji: '🎤', title: 'You haven\'t hosted yet', sub: 'Create your first outing and rally your crew.' },
    Past: { emoji: '🕰️', title: 'No past outings', sub: 'Outings you\'ve attended will show up here.' },
  };
  const m = messages[tab];
  return (
    <View style={{ alignItems: 'center', paddingVertical: 60, paddingHorizontal: sp.xl }}>
      <Text style={{ fontSize: 40, marginBottom: 12 }}>{m.emoji}</Text>
      <Syne size={18} style={{ color: t.text, marginBottom: 6 }}>{m.title}</Syne>
      <Sans size={13} color={t.textDim} style={{ textAlign: 'center' }}>{m.sub}</Sans>
    </View>
  );
}

export function MyOutingsScreen({ navigation }: any) {
  const { t } = useTheme();
  const [activeTab, setActiveTab] = useState<Tab>('Upcoming');

  const upcoming = useAppStore((s) => s.getMyUpcomingOutings());
  const pending = useAppStore((s) => s.getMyPendingOutings());
  const hosted = useAppStore((s) => s.getMyHostedOutings());
  const past = useAppStore((s) => s.getMyPastOutings());

  const data: Record<Tab, Outing[]> = { Upcoming: upcoming, Pending: pending, Hosted: hosted, Past: past };
  const list = data[activeTab];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="My Outings" showNotification={false} />

      {/* Tab Switcher */}
      <View
        style={{
          flexDirection: 'row',
          borderBottomWidth: 2,
          borderBottomColor: t.border,
          backgroundColor: t.surfaceHigh,
        }}
      >
        {TABS.map((tab) => {
          const isActive = tab === activeTab;
          const count = data[tab].length;
          return (
            <Pressable
              key={tab}
              onPress={() => setActiveTab(tab)}
              style={{
                flex: 1,
                alignItems: 'center',
                paddingVertical: 12,
                borderBottomWidth: isActive ? 3 : 0,
                borderBottomColor: t.text,
              }}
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
          <EmptyState tab={activeTab} />
        ) : (
          list.map((outing) => (
            <OutingRow
              key={outing.id}
              outing={outing}
              onPress={() => navigation.navigate('OutingDetails', { outingId: outing.id })}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}
