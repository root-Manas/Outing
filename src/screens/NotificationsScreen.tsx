import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { InboxNotification, refreshNotifications, markInboxRead } from '../services/notificationService';
import { View, ScrollView, RefreshControl, Pressable, Alert } from 'react-native';
import { Header } from '../components/Header';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { Syne, Sans } from '../components/Wordmark';
import { useAppStore } from '../store/appStore';

export function NotificationsScreen({ navigation }: any) {
  const { t } = useTheme();
  const notifications = useAppStore((s) => s.notifications);
  const owner = useAppStore(s => s.session?.user?.id);
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    if (!owner) return;
    setRefreshing(true);
    try { await refreshNotifications(owner); } finally { setRefreshing(false); }
  };
  useFocusEffect(useCallback(() => {
    if (owner) void refreshNotifications(owner);
  }, [owner]));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        back
        showNotification={false}
        onBack={() => navigation.goBack()}
        title="Notifications"
        right={
          <Pressable onPress={() => { void markInboxRead(); }} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
            <Sans size={11} weight="700" color={t.text}>Mark all read</Sans>
          </Pressable>
        }
      />

      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
        contentContainerStyle={{ padding: sp.lg, paddingBottom: 100 }}>
        {notifications.length === 0 ? (
          <View style={{ paddingVertical: 24, alignItems: 'center' }}>
            <Sans size={13} color={t.textDim}>No notifications yet.</Sans>
          </View>
        ) : null}

        {notifications.map((notification: InboxNotification) => (
          <Pressable
            key={notification.id}
            onPress={async () => {
              void markInboxRead(notification.id);
              if (notification.postId) {
                navigation.navigate('PostDetails', { postId: notification.postId });
              } else if (notification.outingId) {
                navigation.navigate('OutingDetails', { outingId: notification.outingId });
              } else if (notification.groupId) {
                navigation.navigate('GroupDetails', { groupId: notification.groupId });
              } else if (notification.type === 'chat_request' || notification.type === 'note' || notification.chatId) {
                if (notification.id < 0 && notification.chatId) {
                  const lookup = useAppStore.getState();
                  if (!lookup.chatGroups.some(item => item.backendConversationId === notification.chatId)
                    && !lookup.directConversations.some(item => item.backendConversationId === notification.chatId)) {
                    await lookup.syncChatData({ force: true });
                    if (useAppStore.getState().session?.user?.id !== owner || !navigation.isFocused()) return;
                  }
                }
                const state = useAppStore.getState();
                const group = state.chatGroups.find(item => notification.chatId && item.backendConversationId === notification.chatId);
                const direct = state.directConversations.find(item => notification.chatId
                  ? (notification.id < 0 ? item.backendConversationId : item.id) === notification.chatId
                  : item.userId === notification.userId);
                if (notification.chatId && notification.id < 0 && !group && !direct) {
                  Alert.alert('Conversation unavailable', 'Refresh your inbox and try again.');
                  return;
                }
                const params = group ? { groupId: group.id } : direct ? { directId: direct.id } : { userUid: notification.actorUid };
                navigation.navigate('ChatThread', params);
              } else if (notification.actorUid) {
                navigation.navigate('UserDetails', { userUid: notification.actorUid });
              } else if (notification.userId) {
                navigation.navigate('UserDetails', { userId: notification.userId });
              }
            }}
            style={{
              borderWidth: 2,
              borderColor: notification.read ? t.border : t.text,
              backgroundColor: notification.read ? t.surface : t.surfaceHigh,
              padding: sp.md,
              marginBottom: 10,
            }}
          >
            <Syne size={13} style={{ color: t.text, marginBottom: 4 }}>{notification.message}</Syne>
            <Sans size={11} color={t.textDim}>{notification.createdAt}</Sans>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
