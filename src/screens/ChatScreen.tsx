import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, ScrollView, Pressable, TextInput, Modal } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { sp } from '../theme/tokens';
import { PEOPLE } from '../data/mock';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { SkillTag } from '../components/Tags';
import { NeoBtn } from '../components/NeoBtn';
import { ChatRequestStatus, DirectMessageSendStatus, GroupMessageSendStatus, SendNoteStatus, useAppStore } from '../store/appStore';

type ActiveThread = { type: 'direct' | 'group' | 'user'; id: number } | null;

const chatRequestStatusNotice = (status: ChatRequestStatus) => {
  if (status === 'requested') return 'Chat request sent.';
  if (status === 'already') return 'Request is already pending.';
  if (status === 'self') return 'You cannot request chat with yourself.';
  if (status === 'blocked') return 'You cannot send a request to this user.';
  return 'This account is already message-ready.';
};

const noteStatusNotice = (status: SendNoteStatus) => {
  if (status === 'sent') return 'Note sent.';
  if (status === 'already') return 'Note already sent.';
  if (status === 'empty') return 'Write a note before sending.';
  if (status === 'self') return 'You cannot send a note to yourself.';
  if (status === 'blocked') return 'You cannot send a note to this user.';
  return 'This account can already be messaged directly.';
};

const directSendStatusNotice = (status: DirectMessageSendStatus) => {
  if (status === 'empty') return 'Type a message to send.';
  if (status === 'conversation_not_found') return 'Conversation is unavailable.';
  if (status === 'profile_private') return 'This account is private. Request chat or send a note.';
  if (status === 'blocked') return 'You cannot message this user.';
  return 'Message could not be sent from this session.';
};

const groupSendStatusNotice = (status: GroupMessageSendStatus) => {
  if (status === 'empty') return 'Type a message to send.';
  if (status === 'group_not_found') return 'Group thread is unavailable.';
  if (status === 'not_member') return 'You are no longer a member of this group.';
  return 'Message could not be sent from this session.';
};

export function ChatScreen({ route, navigation }: any) {
  const { t } = useTheme();
  const userId = route?.params?.userId as number | undefined;
  const groupId = route?.params?.groupId as number | undefined;
  const scrollRef = useRef<ScrollView>(null);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const canMessageUser = useAppStore((s) => s.canMessageUser);
  const requestChat = useAppStore((s) => s.requestChat);
  const sendNote = useAppStore((s) => s.sendNote);
  const openDirectConversation = useAppStore((s) => s.openDirectConversation);
  const createDirectConversation = useAppStore((s) => s.createDirectConversation);
  const sendDirectMessage = useAppStore((s) => s.sendDirectMessage);
  const sendGroupMessage = useAppStore((s) => s.sendGroupMessage);
  const markConversationRead = useAppStore((s) => s.markConversationRead);
  const directConversations = useAppStore((s) => s.directConversations);
  const chatGroups = useAppStore((s) => s.chatGroups);
  const incomingRequests = useAppStore((s) => s.incomingRequests);
  const acceptChatRequest = useAppStore((s) => s.acceptChatRequest);
  const declineChatRequest = useAppStore((s) => s.declineChatRequest);

  const [active, setActive] = useState<ActiveThread>(null);
  const [tab, setTab] = useState<'direct' | 'groups' | 'requests'>('direct');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [noteVisible, setNoteVisible] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const pushNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 2200);
  };

  useEffect(() => {
    if (typeof groupId === 'number') {
      setActive({ type: 'group', id: groupId });
      return;
    }
    if (typeof userId === 'number') {
      const directId = openDirectConversation(userId);
      if (directId > 0) {
        setActive({ type: 'direct', id: directId });
      } else {
        setActive({ type: 'user', id: userId });
      }
    }
  }, [groupId, openDirectConversation, userId]);

  useEffect(() => {
    if (active && (active.type === 'direct' || active.type === 'group')) {
      markConversationRead(active.id, active.type);
    }
  }, [active, markConversationRead]);

  const directRows = useMemo(
    () =>
      directConversations.map((conversation) => {
        const person = PEOPLE.find((p) => p.id === conversation.userId) || PEOPLE[0];
        const lastMessage = conversation.messages[conversation.messages.length - 1];
        return {
          type: 'direct' as const,
          id: conversation.id,
          name: person.name,
          avatar: person.avatar,
          skill: person.skill,
          preview: lastMessage?.text || 'Start a conversation',
          time: lastMessage?.time || '',
          updatedAt: conversation.updatedAt,
          unreadCount: conversation.unreadCount || 0,
        };
      }),
    [directConversations],
  );

  const groupRows = useMemo(
    () =>
      chatGroups
        .filter((group) => group.memberIds.includes(currentUserId))
        .map((group) => {
          const lastMessage = group.messages[group.messages.length - 1];
          return {
            type: 'group' as const,
            id: group.id,
            name: group.name,
            avatar: 'GRP',
            skill: 'intermediate',
            preview: lastMessage?.text || 'Group created',
            time: lastMessage?.time || '',
            updatedAt: group.updatedAt,
            unreadCount: group.unreadCount || 0,
          };
        }),
    [chatGroups, currentUserId],
  );

  const visibleDirectRows = directRows
    .filter((row) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return row.name.toLowerCase().includes(q) || row.preview.toLowerCase().includes(q);
    })
    .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));

  const visibleGroupRows = groupRows
    .filter((row) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return row.name.toLowerCase().includes(q) || row.preview.toLowerCase().includes(q);
    })
    .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));

  const activeDirect = active?.type === 'direct' ? directConversations.find((conversation) => conversation.id === active.id) : null;
  const activeGroup = active?.type === 'group' ? chatGroups.find((group) => group.id === active.id) : null;
  const activeDirectUser = active?.type === 'user' ? PEOPLE.find(p => p.id === active.id) : (activeDirect ? PEOPLE.find((person) => person.id === activeDirect.userId) : null);
  const canDirectMessage = activeDirectUser ? canMessageUser(activeDirectUser.id) : true;

  const activeMessages = active?.type === 'group' ? activeGroup?.messages || [] : activeDirect?.messages || [];
  const activeTitle = active?.type === 'group' ? activeGroup?.name || 'Group Chat' : activeDirectUser?.name || 'Chat';
  const activeSkill = active?.type === 'group' ? 'advanced' : activeDirectUser?.skill || 'intermediate';

  const send = () => {
    if (!active) return;

    if (active.type === 'group') {
      const status = sendGroupMessage(active.id, input);
      if (status !== 'sent') {
        pushNotice(groupSendStatusNotice(status));
        return;
      }
    } else if (active.type === 'user') {
      const conversationId = createDirectConversation(active.id);
      const status = sendDirectMessage(conversationId, input);
      if (status !== 'sent') {
        pushNotice(directSendStatusNotice(status));
        return;
      }
      setActive({ type: 'direct', id: conversationId });
    } else {
      const status = sendDirectMessage(active.id, input);
      if (status !== 'sent') {
        pushNotice(directSendStatusNotice(status));
        return;
      }
    }

    setInput('');
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  };

  if (active) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Header title={activeTitle} back onBack={() => setActive(null)} right={<SkillTag level={activeSkill} />} showNotification={false} />
        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: sp.lg, paddingBottom: 160 }}>
          {activeMessages.map((message) => (
            <View key={message.id} style={{ flexDirection: 'row', justifyContent: message.fromUserId === currentUserId ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
              <View style={{ backgroundColor: message.fromUserId === currentUserId ? t.text : t.surface, borderWidth: 2, borderColor: message.fromUserId === currentUserId ? t.text : t.border, shadowColor: t.shadow, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 2, paddingHorizontal: 14, paddingVertical: 10, maxWidth: '75%' }}>
                <Sans size={14} color={message.fromUserId === currentUserId ? t.bg : t.text} style={{ lineHeight: 21 }}>{message.text}</Sans>
                <Sans size={10} color={message.fromUserId === currentUserId ? `${t.bg}80` : t.textDim} style={{ marginTop: sp.xs, textAlign: message.fromUserId === currentUserId ? 'right' : 'left' }}>
                  {message.time} {message.fromUserId === currentUserId ? (message.read ? '• Read' : '• Delivered') : ''}
                </Sans>
              </View>
            </View>
          ))}
          {activeMessages.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 34 }}>
              <Sans size={14} color={t.textDim}>No messages yet.</Sans>
            </View>
          ) : null}
        </ScrollView>

        {(active.type === 'direct' || active.type === 'user') && !canDirectMessage ? (
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, padding: sp.lg }}>
            <Sans size={12} color={t.textSub} style={{ marginBottom: 10 }}>
              This account is private. Send a request to chat, or share a short note.
            </Sans>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <NeoBtn
                full
                small
                onPress={() => {
                  if (!activeDirectUser) {
                    pushNotice('Could not resolve this profile.');
                    return;
                  }
                  pushNotice(chatRequestStatusNotice(requestChat(activeDirectUser.id)));
                }}
                style={{ flex: 1 }}
              >
                Request to Chat
              </NeoBtn>
              <NeoBtn full small invert onPress={() => setNoteVisible(true)} style={{ flex: 1 }}>Send Note</NeoBtn>
            </View>
          </View>
        ) : (
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, paddingHorizontal: sp.md, paddingVertical: 10, flexDirection: 'row' }}>
            <TextInput
              value={input}
              onChangeText={setInput}
              onSubmitEditing={send}
              placeholder={active.type === 'group' ? 'Message group...' : 'Write a message...'}
              placeholderTextColor={t.textDim}
              style={{ flex: 1, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, borderRightWidth: 0, fontFamily: 'DMSans_400Regular', fontSize: 14, color: t.text }}
            />
            <Pressable onPress={send} style={{ backgroundColor: t.text, borderWidth: 2, borderColor: t.text, paddingHorizontal: sp.lg, paddingVertical: 12, justifyContent: 'center' }}>
              <Syne size={14} style={{ color: t.bg }}>→</Syne>
            </Pressable>
          </View>
        )}

        <Modal visible={noteVisible} transparent animationType="fade" onRequestClose={() => setNoteVisible(false)}>
          <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
            <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
              <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
                <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Send a Note</Syne>
                <Sans size={13} color={t.textSub}>Introduce yourself with a thoughtful note.</Sans>
              </View>
              <View style={{ padding: sp.lg }}>
                <TextInput value={noteText} onChangeText={setNoteText} multiline placeholder="Write your note..." placeholderTextColor={t.textDim} style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, minHeight: 100, textAlignVertical: 'top', padding: sp.md, color: t.text, fontFamily: 'DMSans_400Regular', marginBottom: sp.md }} />
                <View style={{ flexDirection: 'row', gap: sp.sm }}>
                  <NeoBtn full small onPress={() => setNoteVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
                  <NeoBtn
                    full
                    small
                    invert
                    onPress={() => {
                      if (!activeDirectUser) {
                        pushNotice('Could not resolve this profile.');
                        return;
                      }
                      const status = sendNote(activeDirectUser.id, noteText);
                      pushNotice(noteStatusNotice(status));
                      if (status === 'sent' || status === 'already' || status === 'not_required') {
                        setNoteVisible(false);
                        setNoteText('');
                      }
                    }}
                    style={{ flex: 1 }}
                  >
                    Send
                  </NeoBtn>
                </View>
              </View>
            </View>
          </View>
        </Modal>

        {notice ? (
          <View style={{ position: 'absolute', left: sp.lg, right: sp.lg, bottom: 90, backgroundColor: t.text, borderWidth: 2, borderColor: t.text, padding: 12 }}>
            <Sans size={12} color={t.bg}>{notice}</Sans>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header wordmark showNotification={false} />
      
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: t.border }}>
        {(['direct', 'groups', 'requests'] as const).map((tId) => {
          const isActive = tab === tId;
          const display = tId === 'requests' && incomingRequests.length > 0 ? `Requests (${incomingRequests.length})` : tId.charAt(0).toUpperCase() + tId.slice(1);
          return (
            <Pressable key={tId} onPress={() => setTab(tId)} style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderBottomWidth: 2, borderBottomColor: isActive ? t.text : 'transparent' }}>
              <Syne size={13} style={{ color: isActive ? t.text : t.textDim }}>{display}</Syne>
            </Pressable>
          );
        })}
      </View>

      {tab !== 'requests' && (
        <View style={{ paddingHorizontal: sp.lg, paddingVertical: sp.md, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput value={search} onChangeText={setSearch} placeholder={tab === 'direct' ? "Search friends..." : "Search groups..."} placeholderTextColor={t.textDim} style={{ flex: 1, backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, paddingHorizontal: sp.md, paddingVertical: 8, borderRadius: 20, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 13 }} />
          {tab === 'groups' && (
            <Pressable onPress={() => navigation.getParent()?.navigate('CreateChatGroup')} style={{ backgroundColor: t.text, borderWidth: 2, borderColor: t.text, paddingHorizontal: 12, paddingVertical: 10 }}>
              <Sans size={11} weight="700" color={t.bg}>+ Group</Sans>
            </Pressable>
          )}
        </View>
      )}

      <ScrollView contentContainerStyle={{ paddingBottom: 100, paddingTop: 8 }}>
        {tab === 'direct' && (
          visibleDirectRows.length > 0 ? visibleDirectRows.map((conversation) => (
            <Pressable key={`direct-${conversation.id}`} onPress={() => setActive({ type: 'direct', id: conversation.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: sp.lg, marginBottom: 10, paddingHorizontal: sp.md, paddingVertical: 13, borderWidth: 2, borderColor: t.border, borderLeftWidth: 5, borderLeftColor: t.text, backgroundColor: t.surface }}>
              <View style={{ width: 44, height: 44, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', shadowColor: t.shadow, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 2 }}>
                <Syne size={11} style={{ color: t.text }}>{conversation.avatar}</Syne>
              </View>
              <View style={{ flex: 1 }}>
                <Syne size={14} style={{ color: t.text, marginBottom: 3 }}>{conversation.name}</Syne>
                <Sans size={12} weight={conversation.unreadCount > 0 ? "700" : "400"} color={conversation.unreadCount > 0 ? t.text : t.textDim} numberOfLines={1}>{conversation.preview}</Sans>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Sans size={11} color={conversation.unreadCount > 0 ? t.text : t.textDim}>{conversation.time}</Sans>
                {conversation.unreadCount > 0 ? (
                  <View style={{ backgroundColor: t.text, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10 }}>
                    <Sans size={10} weight="700" color={t.bg}>{conversation.unreadCount}</Sans>
                  </View>
                ) : null}
              </View>
            </Pressable>
          )) : (
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: sp.xl }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Sans size={24}>💬</Sans>
              </View>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>No Messages Yet</Syne>
              <Sans size={14} color={t.textDim} style={{ textAlign: 'center', lineHeight: 22 }}>When you connect with friends or request a chat, threads will appear here.</Sans>
            </View>
          )
        )}
        
        {tab === 'groups' && (
          visibleGroupRows.length > 0 ? visibleGroupRows.map((conversation) => (
            <Pressable key={`group-${conversation.id}`} onPress={() => setActive({ type: 'group', id: conversation.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: sp.lg, marginBottom: 10, paddingHorizontal: sp.md, paddingVertical: 13, borderWidth: 2, borderColor: t.border, borderLeftWidth: 5, borderLeftColor: t.text, backgroundColor: t.surface }}>
              <View style={{ width: 44, height: 44, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', shadowColor: t.shadow, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 2 }}>
                <Syne size={11} style={{ color: t.text }}>GRP</Syne>
              </View>
              <View style={{ flex: 1 }}>
                <Syne size={14} style={{ color: t.text, marginBottom: 3 }}>{conversation.name}</Syne>
                <Sans size={12} weight={conversation.unreadCount > 0 ? "700" : "400"} color={conversation.unreadCount > 0 ? t.text : t.textDim} numberOfLines={1}>{conversation.preview}</Sans>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Sans size={11} color={conversation.unreadCount > 0 ? t.text : t.textDim}>{conversation.time}</Sans>
                {conversation.unreadCount > 0 ? (
                  <View style={{ backgroundColor: t.text, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10 }}>
                    <Sans size={10} weight="700" color={t.bg}>{conversation.unreadCount}</Sans>
                  </View>
                ) : null}
              </View>
            </Pressable>
          )) : (
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: sp.xl }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Sans size={24}>⛺</Sans>
              </View>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>No Group Chats</Syne>
              <Sans size={14} color={t.textDim} style={{ textAlign: 'center', lineHeight: 22, ...(tab==='groups' ? {marginBottom: sp.lg} : {}) }}>Create an outing or join a crew to coordinate plans here.</Sans>
              <NeoBtn onPress={() => navigation.getParent()?.navigate('CreateChatGroup')}>Create a Group</NeoBtn>
            </View>
          )
        )}

        {tab === 'requests' && (
          incomingRequests.length > 0 ? incomingRequests.map((req) => {
            const person = PEOPLE.find(p => p.id === req.userId);
            if (!person) return null;
            return (
              <View key={`req-${req.id}`} style={{ marginHorizontal: sp.lg, marginBottom: 12, padding: sp.md, backgroundColor: t.surface, borderWidth: 2, borderColor: t.border }}>
                <Pressable onPress={() => navigation.navigate('UserDetails', { userId: person.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: sp.sm }}>
                  <View style={{ width: 40, height: 40, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
                    <Syne size={12} style={{ color: t.text }}>{person.avatar}</Syne>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Syne size={14} style={{ color: t.text }}>{person.name}</Syne>
                    <Sans size={11} color={t.textDim}>Wants to {req.type === 'note' ? 'send a note' : 'connect'} · {req.time}</Sans>
                  </View>
                </Pressable>
                {req.text ? (
                  <View style={{ padding: sp.sm, backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border, marginBottom: sp.sm }}>
                    <Sans size={13} color={t.textSub} style={{ fontStyle: 'italic', lineHeight: 20 }}>"{req.text}"</Sans>
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', gap: sp.sm, marginTop: 4 }}>
                  <NeoBtn small invert onPress={() => acceptChatRequest(req.id)} style={{ flex: 1 }}>Accept</NeoBtn>
                  <NeoBtn small danger onPress={() => declineChatRequest(req.id)} style={{ flex: 1 }}>Decline</NeoBtn>
                </View>
              </View>
            );
          }) : (
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: sp.xl }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Sans size={24}>📥</Sans>
              </View>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Inbox Zero</Syne>
              <Sans size={14} color={t.textDim} style={{ textAlign: 'center', lineHeight: 22 }}>You have no pending message requests.</Sans>
            </View>
          )
        )}
      </ScrollView>
    </View>
  );
}

