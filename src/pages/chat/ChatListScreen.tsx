import { chatPreviewText } from '../../features/chat/chatLocation.ts';
import React, { useCallback, useMemo, useState } from 'react';
import { View, FlatList, TextInput, Pressable } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';

import { Header } from '../../components/Header.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { ThreadRow } from '../../components/chat/ChatComponents.tsx';
import { useAppStore, UserRef, stableUserIdFromUuid } from '../../store/appStore.ts';

import { initials as toInitials } from '../../lib/format';
import { threadPreferenceKey, useThreadPreferences } from '../../features/chat/threadPreferences.ts';

interface ChatListScreenProps {
  onOpenThread: (type: 'direct' | 'group' | 'user', id: UserRef) => void;
  navigation: any;
}

export function ChatListScreen({ onOpenThread, navigation }: ChatListScreenProps) {
  const { t } = useTheme();
  const currentUserId = useAppStore((s) => s.currentUserId);
  const directConversations = useAppStore((s) => s.directConversations);
  const chatGroups = useAppStore((s) => s.chatGroups);
  const syncChatData = useAppStore((s) => s.syncChatData);

  const [tab, setTab] = useState<'all' | 'groups'>('all');
  const [search, setSearch] = useState('');
  const account = useAppStore((state) => state.session?.user?.id ?? String(state.currentUserId));
  const preferences = useThreadPreferences((state) => state.threads);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncChatData({ force: true });
    } finally {
      setRefreshing(false);
    }
  }, [syncChatData]);

  const getNumericUserId = useCallback((id: UserRef) => (
    typeof id === 'number' ? id : stableUserIdFromUuid(id)
  ), []);

  const getPerson = useCallback((id: UserRef) => {
    const num = getNumericUserId(id);
    if (String(id) === String(currentUserId)) {
      const p = useAppStore.getState().profile;
      return { id, num, name: p.name || 'You', avatar: p.initials || 'ME' };
    }
    return { id, num, name: 'Member', avatar: 'M' };
  }, [currentUserId, getNumericUserId]);

  const directRows = useMemo(() => directConversations.map((conv) => {
    const person = getPerson(conv.userId);
    const lastMsg = conv.messages[conv.messages.length - 1];
    const key = threadPreferenceKey(account, 'direct', conv.targetUserUid ?? conv.userId);
    return {
      type: 'direct' as const,
      id: conv.id,
      name: conv.displayName || person.name,
      avatar: conv.displayName?.trim().slice(0, 1).toUpperCase() || person.avatar,
      preview: lastMsg?.deleted ? 'Message deleted' : (chatPreviewText(lastMsg?.text || '') || 'Start a conversation'),
      time: lastMsg?.time || '',
      updatedAt: conv.updatedAt,
      unreadCount: conv.unreadCount || 0,
      pinned: !!preferences[key]?.pinned,
      muted: !!preferences[key]?.muted,
    };
  }), [directConversations, account, preferences, getPerson]);

  const groupRows = useMemo(() => chatGroups
    .filter((g) => g.memberIds.some((id) => String(id) === String(currentUserId)))
    .map((group) => {
      const lastMsg = group.messages[group.messages.length - 1];
      const sender = lastMsg && (lastMsg.fromUserId === currentUserId ? 'You' : group.memberNames?.[lastMsg.fromUserId] || 'Member');
      const preview = lastMsg?.deleted ? 'Message deleted' : chatPreviewText(lastMsg?.text || '');
      const key = threadPreferenceKey(account, 'group', group.backendGroupId ?? group.id);
      return {
        type: 'group' as const,
        photoId: group.photoId,
        conversationId: group.backendConversationId,
        id: group.id,
        name: group.name,
        avatar: toInitials(group.name, 'G'),
        preview: preview ? `${sender}: ${preview}` : 'Group created',
        time: lastMsg?.time || '',
        updatedAt: group.updatedAt,
        unreadCount: group.unreadCount || 0,
        pinned: !!preferences[key]?.pinned,
        muted: !!preferences[key]?.muted,
      };
    }), [chatGroups, currentUserId, account, preferences]);

  const filterSort = <T extends { id: number; updatedAt: number; name: string; preview: string; pinned: boolean }>(rows: T[]) =>
    rows
      .filter((r) => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return r.name.toLowerCase().includes(q) || r.preview.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt - a.updatedAt) || (b.id - a.id);
      });

  const visible = filterSort(tab === 'groups' ? groupRows : [...directRows, ...groupRows]);

  const unreadDirectCount = directRows.reduce((s, r) => s + (r.muted ? 0 : r.unreadCount), 0);
  const unreadGroupCount = groupRows.reduce((s, r) => s + (r.muted ? 0 : r.unreadCount), 0);

  const tabs = [
    { key: 'all' as const, label: 'All chats', badge: unreadDirectCount + unreadGroupCount },
    { key: 'groups' as const, label: 'Groups', badge: unreadGroupCount },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title="Messages" showNotification={false} />
      <View style={{ flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: t.borderHi }}>
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => { setTab(item.key); setSearch(''); }}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderBottomWidth: 2.5, borderBottomColor: active ? t.borderHi : 'transparent' }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Syne size={13} style={{ color: active ? t.text : t.textDim }}>{item.label}</Syne>
                {item.badge > 0 ? (
                  <View style={{ backgroundColor: t.text, borderRadius: 999, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                    <Sans size={9} weight="700" color={t.bg}>{item.badge}</Sans>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

        <View style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={tab === 'all' ? 'Search all chats' : 'Search groups'}
            placeholderTextColor={t.textMute}
            style={{
              flex: 1,
              backgroundColor: t.surface,
              borderWidth: 2,
              borderBottomWidth: 4,
              borderColor: t.borderHi,
              borderRadius: 12,
              paddingHorizontal: 14,
              minHeight: 46,
              color: t.text,
              fontFamily: 'DMSans_500Medium',
              fontSize: 14,
            }}
          />
        </View>

        <FlatList
          ListHeaderComponent={tab === 'groups' && !search.trim() ? (
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CreateChatGroup')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 10, padding: 12, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, backgroundColor: t.surface }}>
              <View style={{ width: 46, height: 46, borderRadius: 10, backgroundColor: t.invBg, alignItems: 'center', justifyContent: 'center' }}>
                <Sans size={22} weight="700" color={t.bg}>+</Sans>
              </View>
              <Syne size={14} style={{ color: t.text }}>Create New Group</Syne>
            </Pressable>
          ) : null}
          data={visible}
          keyExtractor={row => `${row.type}-${row.id}`}
          keyboardShouldPersistTaps="handled"
          refreshing={refreshing}
          onRefresh={onRefresh}
          renderItem={({ item }) => <ThreadRow
            photoId={item.type === 'group' ? item.photoId : undefined} conversationId={item.type === 'group' ? item.conversationId : undefined}
            name={item.name} avatar={item.avatar} preview={item.preview} time={item.time}
            unreadCount={item.muted ? 0 : item.unreadCount} pinned={item.pinned} muted={item.muted}
            onPress={() => onOpenThread(item.type, item.id)} t={t}
          />}
          ListEmptyComponent={<View style={{ paddingHorizontal: 24, paddingVertical: 56, alignItems: 'center', gap: 8 }}>
            <Syne size={20} style={{ color: t.text }}>{search.trim() ? 'No matching chats' : tab === 'groups' ? 'No group chats yet' : 'Your inbox is empty'}</Syne>
          </View>}
        />
    </View>
  );
}
