import React, { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Header } from '../../components/Header.tsx';
import { Sans } from '../../components/Wordmark.tsx';
import { markInboxRead, notificationDestination, refreshNotifications, type InboxNotification } from '../../features/notifications/notificationService.ts';
import { useAppStore } from '../../store/appStore.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';

const labels: Record<InboxNotification['type'], string> = {
  chat: 'Message', chat_request: 'Message request', note: 'Note', like: 'Like', comment: 'Comment',
  follow: 'Follower', follow_request: 'Follow request', outing_request: 'Guest list',
  outing_approved: 'Outing update', outing_declined: 'Outing update', safety: 'Safety', system: 'Activity',
};
function timeLabel(value: string) {
  const stamp = new Date(value);
  if (Number.isNaN(stamp.getTime())) return value;
  const minutes = Math.max(0, Math.floor((Date.now() - stamp.getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + 'm ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago';
  return stamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric',
    ...(stamp.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}) });
}

export function NotificationsScreen({ navigation }: any) {
  const { t } = useTheme();
  const notifications = useAppStore(s => s.notifications);
  const owner = useAppStore(s => s.session?.user?.id);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const latest = useRef(0);
  useFocusEffect(useCallback(() => {
    if (owner) void refreshNotifications(owner);
    return () => { latest.current++; };
  }, [owner]));
  const refresh = async () => {
    if (!owner) return;
    setRefreshing(true);
    try { await refreshNotifications(owner); } finally { setRefreshing(false); }
  };
  const open = async (item: InboxNotification) => {
    if (!owner) return;
    const version = ++latest.current;
    setNotice('');
    const route = await notificationDestination(owner, item);
    if (latest.current !== version || useAppStore.getState().session?.user?.id !== owner || !navigation.isFocused()) return;
    if (route) navigation.navigate(route.name, route.params);
    else if (item.actorUid || item.chatId || item.outingId || item.groupId || item.postId) setNotice('This activity is no longer available.');
  };
  return <View style={{ flex: 1, backgroundColor: t.bg }}>
    <Header back showNotification={false} onBack={() => navigation.goBack()} title="Notifications"
      right={notifications.some(item => !item.read) && <Pressable accessibilityRole="button" accessibilityLabel="Mark all notifications as read"
        onPress={() => void markInboxRead()} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}>
        <Sans size={12} weight="700" color={t.accent}>Read all</Sans>
      </Pressable>} />
    {!!notice && <Sans accessibilityRole="alert" color={t.textSub} style={{ padding: 16 }}>{notice}</Sans>}
    <FlatList data={notifications} keyExtractor={item => typeof item.id === 'number' && item.id >= 0 ? 'local-' + item.id : 'remote-' + String(item.id).replace('-', '')} contentContainerStyle={{ padding: 18, gap: 10, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.text} />}
      ListEmptyComponent={<View style={{ paddingVertical: 40 }}><Sans size={16} weight="700" color={t.text}>No notifications yet</Sans></View>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={(item.read ? '' : 'Unread. ') + item.message}
        onPress={() => void open(item)} style={({ pressed }) => ({ padding: 14, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4,
          borderColor: t.borderHi, backgroundColor: t.surface, opacity: pressed ? 0.75 : 1, flexDirection: 'row', gap: 10, alignItems: 'flex-start' })}>
        <View style={{ width: 7, height: 7, marginTop: 6, borderRadius: 4, backgroundColor: item.read ? 'transparent' : t.accent }} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <Sans size={12} weight="700" color={t.textSub}>{labels[item.type] || 'Activity'}</Sans>
            <Sans size={11} color={t.textDim}>{timeLabel(item.createdAt)}</Sans>
          </View>
          <Sans size={15} weight={item.read ? '400' : '700'} color={t.text}>{item.message}</Sans>
        </View>
      </Pressable>} />
  </View>;
}
