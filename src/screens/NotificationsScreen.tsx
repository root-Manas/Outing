import React from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { Header } from '../components/Header';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { Syne, Sans } from '../components/Wordmark';
import { useAppStore } from '../store/appStore';

export function NotificationsScreen({ navigation }: any) {
  const { t } = useTheme();
  const notifications = useAppStore((s) => s.notifications);
  const markNotificationRead = useAppStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        back
        onBack={() => navigation.goBack()}
        title="Notifications"
        right={
          <Pressable onPress={markAllNotificationsRead} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
            <Sans size={11} weight="700" color={t.text}>Mark all read</Sans>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 100 }}>
        {notifications.length === 0 ? (
          <View style={{ paddingVertical: 24, alignItems: 'center' }}>
            <Sans size={13} color={t.textDim}>No notifications yet.</Sans>
          </View>
        ) : null}

        {notifications.map((notification) => (
          <Pressable
            key={notification.id}
            onPress={() => {
              markNotificationRead(notification.id);
              if (notification.outingId) {
                navigation.navigate('OutingDetails', { outingId: notification.outingId });
              } else if (notification.groupId) {
                navigation.navigate('GroupDetails', { groupId: notification.groupId });
              } else if (notification.type === 'chat_request' || notification.type === 'note' || notification.chatId) {
                navigation.navigate('ChatTab', { userId: notification.userId });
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
