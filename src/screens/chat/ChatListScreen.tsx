import React, { useCallback, useMemo, useState } from 'react';
import { View, ScrollView, TextInput, Pressable, Text, RefreshControl } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

import { Header } from '../../components/Header';
import { Syne, Sans } from '../../components/Wordmark';
import { ThreadRow, ChatAvatar } from '../../components/ChatComponents';
import { useAppStore, UserRef, stableUserIdFromUuid } from '../../store/appStore';

import { threadPreferenceKey, useThreadPreferences } from './threadPreferences';

interface ChatListScreenProps {
  onOpenThread: (type: 'direct' | 'group' | 'user', id: UserRef) => void;
  navigation: any;
}

export function ChatListScreen({ onOpenThread, navigation }: ChatListScreenProps) {
  const { t } = useTheme();
  const currentUserId = useAppStore((s) => s.currentUserId);
  const directConversations = useAppStore((s) => s.directConversations);
  const chatGroups = useAppStore((s) => s.chatGroups);
  const incomingRequests = useAppStore((s) => s.incomingRequests);
  const acceptChatRequest = useAppStore((s) => s.acceptChatRequest);
  const declineChatRequest = useAppStore((s) => s.declineChatRequest);
  const syncBackendData = useAppStore((s) => s.syncBackendData);

  const [tab, setTab] = useState<'direct' | 'groups' | 'requests'>('direct');
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const account = useAppStore((state) => state.session?.user?.id ?? String(state.currentUserId));
  const preferences = useThreadPreferences((state) => state.threads);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncBackendData({ force: true });
    } finally {
      setRefreshing(false);
    }
  }, [syncBackendData]);

  // Use a fallback generator for now since we don't have a backend returning profiles
  const getNumericUserId = useCallback((id: UserRef) => (
    typeof id === 'number' ? id : stableUserIdFromUuid(id)
  ), []);

  const getPerson = useCallback((id: UserRef) => {
    const num = getNumericUserId(id);
    if (String(id) === String(currentUserId)) {
      const p = useAppStore.getState().profile;
      return { id, num, name: p.name || 'You', avatar: p.initials || 'ME' };
    }
    return { id, num, name: `User ${num}`, avatar: '👥' };
  }, [currentUserId, getNumericUserId]);

  // Direct conversation rows
  const directRows = useMemo(() => directConversations.map((conv) => {
    const person = getPerson(conv.userId);
    const lastMsg = conv.messages[conv.messages.length - 1];
    const key = threadPreferenceKey(account, 'direct', conv.targetUserUid ?? conv.userId);
    return {
      type: 'direct' as const,
      id: conv.id,
      name: person.name,
      avatar: person.avatar,
      preview: lastMsg?.deleted ? 'Message deleted' : (lastMsg?.text || 'Start a conversation'),
      time: lastMsg?.time || '',
      updatedAt: conv.updatedAt,
      unreadCount: conv.unreadCount || 0,
      pinned: !!preferences[key]?.pinned,
      muted: !!preferences[key]?.muted,
      archived: !!preferences[key]?.archived,
    };
  }), [directConversations, account, preferences, getPerson]);

  // Group conversation rows
  const groupRows = useMemo(() => chatGroups
    .filter((g) => g.memberIds.some((id) => String(id) === String(currentUserId)))
    .map((group) => {
      const lastMsg = group.messages[group.messages.length - 1];
      const key = threadPreferenceKey(account, 'group', group.backendGroupId ?? group.id);
      return {
        type: 'group' as const,
        id: group.id,
        name: group.name,
        avatar: 'GRP',
        preview: lastMsg?.deleted ? 'Message deleted' : (lastMsg?.text || 'Group created'),
        time: lastMsg?.time || '',
        updatedAt: group.updatedAt,
        unreadCount: group.unreadCount || 0,
        pinned: !!preferences[key]?.pinned,
        muted: !!preferences[key]?.muted,
        archived: !!preferences[key]?.archived,
      };
    }), [chatGroups, currentUserId, account, preferences]);

  const filterSort = <T extends { id: number; updatedAt: number; name: string; preview: string; pinned: boolean; archived: boolean; unreadCount: number }>(rows: T[]) =>
    rows
      .filter((r) => r.archived === showArchived)
      .filter((r) => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return r.name.toLowerCase().includes(q) || r.preview.toLowerCase().includes(q);
      })
      .filter((r) => !unreadOnly || r.unreadCount > 0)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt - a.updatedAt) || (b.id - a.id);
      });

  const visibleDirect = filterSort(directRows);
  const visibleGroups = filterSort(groupRows);

  const unreadDirectCount = directRows.reduce((s, r) => s + (r.muted || r.archived ? 0 : r.unreadCount), 0);
  const unreadGroupCount = groupRows.reduce((s, r) => s + (r.muted || r.archived ? 0 : r.unreadCount), 0);

  const tabs = [
    { key: 'direct' as const, label: 'Direct', badge: unreadDirectCount },
    { key: 'groups' as const, label: 'Groups', badge: unreadGroupCount },
    { key: 'requests' as const, label: 'Requests', badge: incomingRequests.length },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark showNotification={false} />

      {/* Tab bar with badges */}
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: t.border }}>
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderBottomWidth: 2, borderBottomColor: active ? t.text : 'transparent' }}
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

      {/* Search bar */}
      {tab !== 'requests' && (
        <View style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={tab === 'direct' ? 'Search conversations...' : 'Search groups...'}
            placeholderTextColor={t.textDim}
            style={{
              flex: 1,
              backgroundColor: t.surface,
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 999,
              paddingHorizontal: 16,
              paddingVertical: 10,
              color: t.text,
              fontFamily: 'DMSans_500Medium',
              fontSize: 14,
            }}
          />
          <Pressable onPress={() => setShowArchived((value) => !value)} accessibilityRole="button" accessibilityState={{ selected: showArchived }} style={{ justifyContent: 'center', paddingHorizontal: 6 }}>
            <Sans size={11} weight="700" color={showArchived ? t.accent : t.textDim}>Archived</Sans>
          </Pressable>
          <Pressable
            onPress={() => setUnreadOnly((p) => !p)}
            style={{
              borderRadius: 999,
              borderWidth: 1,
              borderColor: unreadOnly ? t.text : t.border,
              backgroundColor: unreadOnly ? t.text : t.surface,
              paddingHorizontal: 12,
              paddingVertical: 10,
            }}
          >
            <Sans size={11} weight="700" color={unreadOnly ? t.bg : t.textSub}>Unread</Sans>
          </Pressable>
        </View>
      )}

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/* Direct tab */}
        {tab === 'direct' && (
          visibleDirect.length > 0 ? visibleDirect.map((conv) => (
            <ThreadRow
              key={`d-${conv.id}`}
              name={conv.name}
              avatar={conv.avatar}
              preview={conv.preview}
              time={conv.time}
              unreadCount={conv.muted ? 0 : conv.unreadCount}
              pinned={conv.pinned}
              muted={conv.muted}
              onPress={() => onOpenThread('direct', conv.id)}
              t={t}
            />
          )) : (
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: 40 }}>
              <Text style={{ fontSize: 48, marginBottom: 16 }}>💬</Text>
              <Syne size={20} style={{ color: t.text, marginBottom: 8, textAlign: 'center' }}>No Messages Yet</Syne>
              <Sans size={14} color={t.textDim} style={{ textAlign: 'center', lineHeight: 22 }}>
                When you connect with friends or request a chat, your conversations will appear here.
              </Sans>
            </View>
          )
        )}

        {/* Groups tab */}
        {tab === 'groups' && (
          <>
            {/* Create group button */}
            <Pressable
              onPress={() => navigation.getParent()?.navigate('CreateChatGroup')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingHorizontal: 16,
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: t.border,
              }}
            >
              <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center' }}>
                <Sans size={22} weight="700" color={t.bg}>+</Sans>
              </View>
              <Syne size={14} style={{ color: t.text }}>Create New Group</Syne>
            </Pressable>

            {visibleGroups.length > 0 ? visibleGroups.map((conv) => (
              <ThreadRow
                key={`g-${conv.id}`}
                name={conv.name}
                avatar={conv.avatar}
                preview={conv.preview}
                time={conv.time}
                unreadCount={conv.muted ? 0 : conv.unreadCount}
                pinned={conv.pinned}
                muted={conv.muted}
                isGroup
                onPress={() => onOpenThread('group', conv.id)}
                t={t}
              />
            )) : (
              <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 40 }}>
                <Text style={{ fontSize: 48, marginBottom: 16 }}>👥</Text>
                <Syne size={20} style={{ color: t.text, marginBottom: 8, textAlign: 'center' }}>No Group Chats</Syne>
                <Sans size={14} color={t.textDim} style={{ textAlign: 'center', lineHeight: 22, marginBottom: 20 }}>
                  Create an outing or start a crew to coordinate plans.
                </Sans>
              </View>
            )}
          </>
        )}

        {/* Requests tab */}
        {tab === 'requests' && (
          incomingRequests.length > 0 ? incomingRequests.map((req) => {
            const person = getPerson(req.userId);
            if (!person) return null;
            return (
              <View key={`req-${req.id}`} style={{ marginHorizontal: 16, marginTop: 12 }}>
                <View style={{ backgroundColor: t.surface, borderRadius: 16, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
                  {/* Requester info */}
                  <Pressable
                    onPress={() => navigation.navigate('UserDetails', { userId: person.num })}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}
                  >
                    <ChatAvatar initials={person.avatar} size={48} t={t} />
                    <View style={{ flex: 1 }}>
                      <Syne size={15} style={{ color: t.text }}>{person.name}</Syne>
                      <Sans size={12} color={t.textDim}>
                        {req.type === 'note' ? 'Sent you a note' : 'Wants to connect'} · {req.time}
                      </Sans>
                    </View>
                  </Pressable>

                  {/* Note text */}
                  {req.text ? (
                    <View style={{ marginHorizontal: 16, marginBottom: 12, padding: 12, backgroundColor: t.surfaceHigh, borderRadius: 12, borderWidth: 1, borderColor: t.border }}>
                      <Sans size={13} color={t.textSub} style={{ fontStyle: 'italic', lineHeight: 20 }}>"{req.text}"</Sans>
                    </View>
                  ) : null}

                  {/* Action buttons */}
                  <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.border }}>
                    <Pressable
                      onPress={() => declineChatRequest(req.id)}
                      style={{ flex: 1, paddingVertical: 14, alignItems: 'center', borderRightWidth: 1, borderRightColor: t.border }}
                    >
                      <Sans size={13} weight="700" color={t.textDim}>Decline</Sans>
                    </Pressable>
                    <Pressable
                      onPress={() => acceptChatRequest(req.id)}
                      style={{ flex: 1, paddingVertical: 14, alignItems: 'center', backgroundColor: t.text }}
                    >
                      <Sans size={13} weight="700" color={t.bg}>Accept</Sans>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          }) : (
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: 40 }}>
              <Text style={{ fontSize: 48, marginBottom: 16 }}>✨</Text>
              <Syne size={20} style={{ color: t.text, marginBottom: 8, textAlign: 'center' }}>All Clear</Syne>
              <Sans size={14} color={t.textDim} style={{ textAlign: 'center', lineHeight: 22 }}>
                You have no pending message requests.
              </Sans>
            </View>
          )
        )}
      </ScrollView>
    </View>
  );
}

