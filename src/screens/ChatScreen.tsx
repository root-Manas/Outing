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

type ActiveThread = { type: 'direct' | 'group'; id: number } | null;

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
  const sendDirectMessage = useAppStore((s) => s.sendDirectMessage);
  const sendGroupMessage = useAppStore((s) => s.sendGroupMessage);
  const directConversations = useAppStore((s) => s.directConversations);
  const chatGroups = useAppStore((s) => s.chatGroups);

  const [active, setActive] = useState<ActiveThread>(null);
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
      }
    }
  }, [groupId, openDirectConversation, userId]);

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
          };
        }),
    [chatGroups, currentUserId],
  );

  const listRows = [...directRows, ...groupRows]
    .filter((row) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return row.name.toLowerCase().includes(q) || row.preview.toLowerCase().includes(q);
    })
    .sort((a, b) => (b.updatedAt - a.updatedAt) || (b.id - a.id));

  const activeDirect = active?.type === 'direct' ? directConversations.find((conversation) => conversation.id === active.id) : null;
  const activeGroup = active?.type === 'group' ? chatGroups.find((group) => group.id === active.id) : null;
  const activeDirectUser = activeDirect ? PEOPLE.find((person) => person.id === activeDirect.userId) : null;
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
                  {message.time}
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

        {active.type === 'direct' && !canDirectMessage ? (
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
      <View style={{ paddingHorizontal: sp.lg, paddingVertical: sp.md, borderBottomWidth: 1, borderBottomColor: t.border, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search friends and chats..." placeholderTextColor={t.textDim} style={{ flex: 1, backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, paddingHorizontal: sp.md, paddingVertical: 8, borderRadius: 20, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 13 }} />
        <Pressable onPress={() => navigation.getParent()?.navigate('CreateChatGroup')} style={{ backgroundColor: t.text, borderWidth: 2, borderColor: t.text, paddingHorizontal: 12, paddingVertical: 10 }}>
          <Sans size={11} weight="700" color={t.bg}>+ Chat Group</Sans>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 100, paddingTop: 8 }}>
        {listRows.map((conversation) => (
          <Pressable key={`${conversation.type}-${conversation.id}`} onPress={() => setActive({ type: conversation.type, id: conversation.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: sp.lg, marginBottom: 10, paddingHorizontal: sp.md, paddingVertical: 13, borderWidth: 2, borderColor: t.border, borderLeftWidth: 5, borderLeftColor: t.text, backgroundColor: t.surface }}>
            <View style={{ width: 44, height: 44, backgroundColor: t.surfaceHigh, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center', shadowColor: t.shadow, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 2 }}>
              <Syne size={11} style={{ color: t.text }}>{conversation.avatar}</Syne>
            </View>
            <View style={{ flex: 1 }}>
              <Syne size={14} style={{ color: t.text, marginBottom: 3 }}>
                {conversation.name} {conversation.type === 'group' ? '· Group' : ''}
              </Syne>
              <Sans size={12} color={t.textDim} numberOfLines={1}>
                {conversation.preview}
              </Sans>
            </View>
            <Sans size={11} color={t.textDim}>{conversation.time}</Sans>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

