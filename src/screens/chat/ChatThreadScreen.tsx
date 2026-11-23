import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, FlatList, TextInput, Pressable, Text, Modal, Animated, Easing, Keyboard, Platform } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import {
  ChatAvatar,
  TypingIndicator,
  MessageActionMenu,
} from '../../components/ChatComponents';
import {
  DirectMessage,
  useAppStore,
  UserRef,
  stableUserIdFromUuid,
} from '../../store/appStore';
import { isUuid } from '../../navigation/routeHelpers';

type ThreadType = 'direct' | 'group' | 'user';
type RetryThreadType = Exclude<ThreadType, 'user'>;
type MessageDeliveryState = 'sending' | 'failed' | 'sent' | 'read';

const getOwnMessageDeliveryState = (msg: DirectMessage): MessageDeliveryState | null => {
  if (msg.deleted) return null;
  if (msg.syncStatus === 'sending') return 'sending';
  if (msg.syncStatus === 'failed') return 'failed';
  if (msg.read) return 'read';
  return 'sent';
};

interface ChatThreadScreenProps {
  type: ThreadType;
  id: UserRef;
  onBack: () => void;
}

/* ─── Bubble (inline, memoized) ──────────────────────────────────────────── */
const Bubble = React.memo(function Bubble({
  msg,
  mine,
  showAvatar,
  senderName,
  avatarInitials,
  replyPreview,
  onLongPress,
  onRetry,
  t,
}: {
  msg: DirectMessage;
  mine: boolean;
  showAvatar: boolean;
  senderName?: string;
  avatarInitials: string;
  replyPreview?: { text: string; deleted?: boolean; sender?: string } | null;
  onLongPress: () => void;
  onRetry?: () => void;
  t: any;
}) {
  const reactions = Object.entries(msg.reactions || {}).filter(([, u]) => u.length > 0);
  const deliveryState = mine ? getOwnMessageDeliveryState(msg) : null;

  return (
    <View style={{ marginBottom: showAvatar ? 8 : 2, paddingHorizontal: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', alignItems: 'flex-end' }}>
        {/* Avatar — only for other people, only on last message in a group */}
        {!mine ? (
          showAvatar ? (
            <View style={{ marginRight: 6, marginBottom: 2 }}>
              <ChatAvatar initials={avatarInitials} size={28} t={t} />
            </View>
          ) : (
            <View style={{ width: 34 }} />
          )
        ) : null}

        <View style={{ maxWidth: '75%' }}>
          {/* Sender name (groups only) */}
          {senderName && !mine && showAvatar ? (
            <Sans size={10} weight="700" color={t.textDim} style={{ marginLeft: 12, marginBottom: 2 }}>{senderName}</Sans>
          ) : null}

          <Pressable
            onLongPress={onLongPress}
            delayLongPress={200}
            style={{
              backgroundColor: mine ? t.text : t.surface,
              borderRadius: 20,
              borderBottomRightRadius: mine ? 6 : 20,
              borderBottomLeftRadius: mine ? 20 : 6,
              paddingHorizontal: 14,
              paddingVertical: 9,
              ...(mine ? {} : { borderWidth: 1, borderColor: t.border }),
            }}
          >
            {/* Reply quote */}
            {replyPreview ? (
              <View style={{ borderLeftWidth: 2, borderLeftColor: mine ? `${t.bg}40` : t.textDim, paddingLeft: 8, marginBottom: 4 }}>
                {replyPreview.sender ? (
                  <Sans size={9} weight="700" color={mine ? `${t.bg}90` : t.textMute}>{replyPreview.sender}</Sans>
                ) : null}
                <Sans size={11} color={mine ? `${t.bg}70` : t.textDim} numberOfLines={1}>
                  {replyPreview.deleted ? 'Message deleted' : replyPreview.text}
                </Sans>
              </View>
            ) : null}

            {/* Attachments */}
            {(msg.attachments || []).map((a) => (
              <View key={`att-${a.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 }}>
                <Text style={{ fontSize: 11 }}>{a.type === 'image' ? '🖼️' : a.type === 'voice' ? '🎤' : '📎'}</Text>
                <Sans size={11} color={mine ? `${t.bg}80` : t.textDim}>{a.name}</Sans>
              </View>
            ))}

            {/* Message text */}
            <Sans
              size={15}
              weight="400"
              color={mine ? t.bg : t.text}
              style={msg.deleted ? { fontStyle: 'italic', opacity: 0.5 } : { lineHeight: 21 }}
            >
              {msg.text}
            </Sans>
          </Pressable>

          {/* Timestamp line */}
          <View style={{ flexDirection: 'row', alignItems: mine ? 'flex-end' : 'flex-start', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 4, marginTop: 2, paddingHorizontal: 4 }}>
            <Sans size={9} color={t.textDim}>
              {msg.time}{msg.edited ? ' · edited' : ''}
            </Sans>
            {mine && !msg.deleted && deliveryState ? (
              deliveryState === 'failed' ? (
                <Pressable onPress={onRetry} hitSlop={6}>
                  <Sans size={9} color="#ef4444">Failed · Tap to retry</Sans>
                </Pressable>
              ) : (
                <Sans size={9} color={t.textDim}>
                  {deliveryState === 'sending' ? 'Sending…' : deliveryState === 'read' ? 'Seen' : 'Sent'}
                </Sans>
              )
            ) : null}
          </View>

          {/* Reactions */}
          {reactions.length > 0 ? (
            <View style={{ flexDirection: 'row', gap: 4, marginTop: 2 }}>
              {reactions.map(([emoji, users]) => (
                <View key={emoji} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: t.surface, borderRadius: 999, borderWidth: 1, borderColor: t.border, paddingHorizontal: 6, paddingVertical: 1 }}>
                  <Text style={{ fontSize: 11 }}>{emoji}</Text>
                  <Sans size={9} weight="600" color={t.textSub}>{users.length}</Sans>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
});

/* ─── Main Screen ─────────────────────────────────────────────────────────── */
export function ChatThreadScreen({ type, id, onBack }: ChatThreadScreenProps) {
  const { t } = useTheme();
  const inputRef = useRef<TextInput>(null);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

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
  const editMessage = useAppStore((s) => s.editMessage);
  const deleteMessage = useAppStore((s) => s.deleteMessage);
  const toggleMessageReaction = useAppStore((s) => s.toggleMessageReaction);
  const retryMessage = useAppStore((s) => (s as { retryMessage: (threadId: number, type: RetryThreadType, messageId: number) => void }).retryMessage);

  const [activeType, setActiveType] = useState<ThreadType>(type);
  const [activeId, setActiveId] = useState(id);
  const [input, setInput] = useState('');
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [editMessageId, setEditMessageId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<DirectMessage | null>(null);
  const [typingName, setTypingName] = useState('');
  const [noteVisible, setNoteVisible] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [prefsVisible, setPrefsVisible] = useState(false);
  const [kbHeight, setKbHeight] = useState(0);
  const [deleteConfirm, setDeleteConfirm] = useState<DirectMessage | null>(null);
  const [attachMenuVisible, setAttachMenuVisible] = useState(false);
  const attachSlide = useRef(new Animated.Value(0)).current;
  const validUserThreadUid = type === 'user' && typeof id === 'string' && isUuid(id) ? id.trim() : '';
  const invalidUserThread = type === 'user' && !validUserThreadUid;

  const toggleAttachMenu = useCallback(() => {
    if (attachMenuVisible) {
      Animated.timing(attachSlide, { toValue: 0, duration: 200, easing: Easing.out(Easing.ease), useNativeDriver: true }).start(() => setAttachMenuVisible(false));
    } else {
      setAttachMenuVisible(true);
      Animated.spring(attachSlide, { toValue: 1, bounciness: 6, speed: 14, useNativeDriver: true }).start();
    }
  }, [attachMenuVisible, attachSlide]);

  useEffect(() => () => timersRef.current.forEach((tm) => clearTimeout(tm)), []);

  // Track keyboard height
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => setKbHeight(e.endCoordinates.height));
    const hideSub = Keyboard.addListener(hideEvent, () => setKbHeight(0));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);
  // Resolve thread
  useEffect(() => {
    if (type === 'user') {
      if (!validUserThreadUid) {
        setActiveType('user');
        setActiveId(id);
        return;
      }
      const targetUserId = stableUserIdFromUuid(validUserThreadUid);
      const directId = openDirectConversation(targetUserId, undefined, validUserThreadUid);
      if (directId > 0) { setActiveType('direct'); setActiveId(directId); }
      else { setActiveType('user'); setActiveId(validUserThreadUid); }
    } else {
      setActiveType(type);
      setActiveId(id);
    }
  }, [type, id, openDirectConversation, validUserThreadUid]);

  useEffect(() => {
    if (activeType === 'direct' || activeType === 'group') markConversationRead(Number(activeId), activeType);
  }, [activeType, activeId, markConversationRead]);

  // Fallback profile generator
  const getNumericUserId = useCallback((uid: UserRef) => (
    typeof uid === 'number' ? uid : (isUuid(uid) ? stableUserIdFromUuid(uid) : 0)
  ), []);

  const getPerson = useCallback((userId: UserRef) => {
    const num = getNumericUserId(userId);
    if (typeof userId === 'string' && !isUuid(userId)) return { id: userId, num, name: 'Member', avatar: '👤' };
    if (String(userId) === String(currentUserId)) return { id: userId, num, name: 'You', avatar: 'YOU' };
    return { id: userId, num, name: `User ${num}`, avatar: '👤' };
  }, [currentUserId, getNumericUserId]);

  const activeDirect = activeType === 'direct' ? directConversations.find((c) => c.id === Number(activeId)) : null;
  const activeGroup = activeType === 'group'
    ? chatGroups.find((g) => g.id === Number(activeId) || g.backendGroupId === Number(activeId) || g.backendConversationId === Number(activeId))
    : null;
  const activeUser = activeType === 'user' && validUserThreadUid
    ? getPerson(validUserThreadUid)
    : (activeDirect ? getPerson(activeDirect.userId) : null);

  const canDM = invalidUserThread ? false : (activeUser ? canMessageUser(activeUser.num) : true);
  const messages = useMemo(
    () => (activeType === 'group' ? (activeGroup?.messages || []) : (activeDirect?.messages || [])),
    [activeDirect?.messages, activeGroup?.messages, activeType],
  );

  // inverted list needs reversed data
  const reversed = useMemo(() => [...messages].reverse(), [messages]);

  const messageMap = useMemo(() => messages.reduce<Record<number, DirectMessage>>((acc, m) => { acc[m.id] = m; return acc; }, {}), [messages]);

  const activeTitle = activeType === 'group' ? (activeGroup?.name || 'Group Chat') : (activeUser?.name || 'Chat');
  const activeInitials = activeType === 'group' ? 'GRP' : (activeUser?.avatar || '??');
  const isOnline = activeUser ? activeUser.num % 3 === 0 : false;
  const activeThreadType: RetryThreadType | null = activeType === 'direct' || activeType === 'group' ? activeType : null;

  const onSend = useCallback(() => {
    if (!input.trim() && !editMessageId) return;

    if (editMessageId && (activeType === 'direct' || activeType === 'group')) {
      editMessage(Number(activeId), activeType, editMessageId, input);
      setInput('');
      setEditMessageId(null);
      return;
    }

    const options = { replyToId: replyToId || undefined };
    if (activeType === 'group') {
      sendGroupMessage(Number(activeId), input, undefined, options);
    } else if (activeType === 'user') {
      if (!validUserThreadUid) {
        return;
      }
      const targetUserId = stableUserIdFromUuid(validUserThreadUid);
      const convId = createDirectConversation(targetUserId, undefined, validUserThreadUid);
      if (convId < 0) {
        setTypingName('');
        return;
      }
      sendDirectMessage(convId, input, undefined, options);
      setActiveType('direct');
      setActiveId(convId);
    } else {
      sendDirectMessage(Number(activeId), input, undefined, options);
    }

    setInput('');
    setReplyToId(null);
    if (attachMenuVisible) toggleAttachMenu();
  }, [input, editMessageId, activeType, activeId, replyToId, editMessage, sendGroupMessage, sendDirectMessage, createDirectConversation, attachMenuVisible, toggleAttachMenu, validUserThreadUid]);

  const onDeleteMsg = useCallback((msg: DirectMessage) => {
    setDeleteConfirm(msg);
  }, []);

  const replyTarget = replyToId ? messageMap[replyToId] : undefined;

  const renderItem = useCallback(({ item: msg, index }: { item: DirectMessage; index: number }) => {
    const mine = String(msg.fromUserId) === String(currentUserId);
    const sender = getPerson(msg.fromUserId);
    // In reversed (inverted) list, the "next" message visually above is index+1
    const nextMsg = reversed[index + 1];
    const showAvatar = !mine && (!nextMsg || nextMsg.fromUserId !== msg.fromUserId);
    const reply = msg.replyToId ? messageMap[msg.replyToId] : undefined;

    return (
      <Bubble
        msg={msg}
        mine={mine}
        showAvatar={showAvatar}
        senderName={activeType === 'group' && !mine ? sender?.name : undefined}
        avatarInitials={sender?.avatar || '?'}
        replyPreview={reply ? { text: reply.text, deleted: reply.deleted, sender: getPerson(reply.fromUserId).name } : null}
        onLongPress={() => setActionMsg(msg)}
        onRetry={activeThreadType && (getOwnMessageDeliveryState(msg) === 'failed') ? () => retryMessage(Number(activeId), activeThreadType, msg.id) : undefined}
        t={t}
      />
    );
  }, [currentUserId, reversed, messageMap, activeType, t, getPerson, activeThreadType, retryMessage, activeId]);

  const keyExtractor = useCallback((m: DirectMessage) => String(m.id), []);

  const hasInput = input.trim().length > 0;
  const bottomPad = Platform.OS === 'ios' ? kbHeight : 0;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingBottom: bottomPad }}>
      {/* ── Header ─────────────────────────────────────────────── */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: t.border, gap: 10 }}>
        <Pressable onPress={onBack} hitSlop={10} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: t.text, transform: [{ rotate: '45deg' }] }} />
        </Pressable>
        <ChatAvatar initials={activeInitials} size={40} online={isOnline} t={t} />
        <Pressable onPress={() => setPrefsVisible(true)} style={{ flex: 1 }}>
          <Syne size={16} style={{ color: t.text }} numberOfLines={1}>{activeTitle}</Syne>
          <Sans size={10} color={isOnline ? '#22c55e' : t.textDim}>
            {activeType === 'group' ? `${activeGroup?.memberIds.length || 0} members` : isOnline ? '● Active now' : 'Offline'}
          </Sans>
        </Pressable>
        <Pressable onPress={() => setPrefsVisible(true)} style={{ width: 36, height: 36, backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
          <Sans size={16} weight="700" color={t.text}>⋯</Sans>
        </Pressable>
      </View>

      {/* ── Messages (inverted FlatList) ────────────────────── */}
      <FlatList
        data={reversed}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        inverted
        contentContainerStyle={{ paddingVertical: 8 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={typingName ? <TypingIndicator name={typingName} t={t} /> : null}
      />

      {/* ── Input Area ─────────────────────────────────────── */}
      {invalidUserThread ? (
        <View style={{ borderTopWidth: 2, borderTopColor: t.border, padding: 16, backgroundColor: t.bg }}>
          <Sans size={12} color={t.textSub} style={{ textAlign: 'center' }}>
            Direct chat requires a valid user UUID. Open the profile from search to start a conversation.
          </Sans>
        </View>
      ) : (activeType === 'direct' || activeType === 'user') && !canDM ? (
        <View style={{ borderTopWidth: 2, borderTopColor: t.border, padding: 16, backgroundColor: t.bg }}>
          <Sans size={12} color={t.textSub} style={{ marginBottom: 10, textAlign: 'center' }}>
            This account is private. Send a request or note.
          </Sans>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <NeoBtn full small onPress={() => activeUser && requestChat(activeUser.num)} style={{ flex: 1 }}>Request</NeoBtn>
            <NeoBtn full small invert onPress={() => setNoteVisible(true)} style={{ flex: 1 }}>Note</NeoBtn>
          </View>
        </View>
      ) : (
        <View style={{ borderTopWidth: 2, borderTopColor: t.border, backgroundColor: t.bg }}>
          {/* Reply / Edit banner */}
          {replyTarget ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, padding: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: t.border, borderLeftWidth: 3, borderLeftColor: t.accent }}>
              <View style={{ flex: 1 }}>
                <Sans size={10} weight="700" color={t.accent}>↩ Replying</Sans>
                <Sans size={12} color={t.textSub} numberOfLines={1}>{replyTarget.deleted ? 'Deleted message' : replyTarget.text}</Sans>
              </View>
              <Pressable onPress={() => setReplyToId(null)} hitSlop={10} style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border }}>
                <Sans size={12} weight="700" color={t.textDim}>✕</Sans>
              </Pressable>
            </View>
          ) : null}
          {editMessageId ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, padding: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: t.border, borderLeftWidth: 3, borderLeftColor: '#f59e0b' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 6 }}>
                <Text style={{ fontSize: 14 }}>✏️</Text>
                <Sans size={12} weight="700" color={t.text}>Editing message</Sans>
              </View>
              <Pressable onPress={() => { setEditMessageId(null); setInput(''); }} hitSlop={10} style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceHigh, borderWidth: 1, borderColor: t.border }}>
                <Sans size={12} weight="700" color={t.textDim}>✕</Sans>
              </Pressable>
            </View>
          ) : null}

          {/* Attachment drawer */}
          {attachMenuVisible ? (
            <Animated.View style={{
              flexDirection: 'row',
              paddingHorizontal: 12,
              paddingVertical: 10,
              gap: 8,
              borderBottomWidth: 1,
              borderBottomColor: t.border,
              backgroundColor: t.surface,
              opacity: attachSlide,
              transform: [{ translateY: attachSlide.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
            }}>
              {[
                { icon: '🖼️', label: 'Photo', key: 'photo' },
                { icon: '📷', label: 'Camera', key: 'camera' },
                { icon: '📍', label: 'Location', key: 'location' },
                { icon: '📎', label: 'File', key: 'file' },
              ].map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => { toggleAttachMenu(); /* TODO: handle each type */ }}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    paddingVertical: 10,
                    backgroundColor: t.bg,
                    borderWidth: 2,
                    borderColor: t.border,
                  }}
                >
                  <Text style={{ fontSize: 20, marginBottom: 4 }}>{item.icon}</Text>
                  <Sans size={10} weight="700" color={t.textDim}>{item.label}</Sans>
                </Pressable>
              ))}
            </Animated.View>
          ) : null}

          {/* Composer row */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8, gap: 6 }}>
            {/* + Attach button */}
            <Pressable
              onPress={toggleAttachMenu}
              style={{
                width: 38,
                height: 38,
                backgroundColor: attachMenuVisible ? t.text : t.surface,
                borderWidth: 2,
                borderColor: t.border,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 1,
              }}
            >
              <Text style={{ fontSize: 18, color: attachMenuVisible ? t.bg : t.text, transform: [{ rotate: attachMenuVisible ? '45deg' : '0deg' }] }}>+</Text>
            </Pressable>

            {/* Text input */}
            <TextInput
              ref={inputRef}
              value={input}
              onChangeText={(text) => {
                // Enter key sends message (newline detected at end)
                if (text.endsWith('\n')) {
                  onSend();
                  return;
                }
                setInput(text);
                if (attachMenuVisible) toggleAttachMenu();
              }}
              onSubmitEditing={onSend}
              placeholder="Message..."
              placeholderTextColor={t.textDim}
              returnKeyType="send"
              blurOnSubmit={false}
              multiline
              maxLength={2000}
              style={{
                flex: 1,
                backgroundColor: t.surface,
                borderWidth: 2,
                borderColor: t.border,
                paddingHorizontal: 14,
                paddingTop: 9,
                paddingBottom: 9,
                fontFamily: 'DMSans_400Regular',
                fontSize: 15,
                color: t.text,
                maxHeight: 120,
                minHeight: 38,
              }}
            />

            {/* Send button */}
            <Pressable
              onPress={onSend}
              disabled={!hasInput && !editMessageId}
              style={{
                width: 38,
                height: 38,
                backgroundColor: (hasInput || editMessageId) ? t.text : t.surface,
                borderWidth: 2,
                borderColor: t.border,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 1,
                opacity: (hasInput || editMessageId) ? 1 : 0.5,
              }}
            >
              <View style={{
                width: 0, height: 0,
                borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 10,
                borderLeftColor: 'transparent', borderRightColor: 'transparent',
                borderBottomColor: (hasInput || editMessageId) ? t.bg : t.textDim,
                transform: [{ rotate: '90deg' }],
                marginLeft: 2,
              }} />
            </Pressable>
          </View>
        </View>
      )}

      {/* ── Action Menu ───────────────────────────────────── */}
      <MessageActionMenu
        visible={!!actionMsg}
        mine={String(actionMsg?.fromUserId) === String(currentUserId)}
        deleted={actionMsg?.deleted}
        onClose={() => setActionMsg(null)}
        onReply={() => {
          if (actionMsg && !actionMsg.deleted) { setReplyToId(actionMsg.id); setEditMessageId(null); }
        }}
        onEdit={() => {
          if (actionMsg && !actionMsg.deleted) { setEditMessageId(actionMsg.id); setReplyToId(null); setInput(actionMsg.text); inputRef.current?.focus(); }
        }}
        onDelete={() => { if (actionMsg) onDeleteMsg(actionMsg); }}
        onReact={(emoji) => {
          if (actionMsg && activeType !== 'user') toggleMessageReaction(Number(activeId), activeType, actionMsg.id, emoji);
        }}
        t={t}
      />

      {/* ── Note Modal ────────────────────────────────────── */}
      <Modal visible={noteVisible} transparent animationType="fade" onRequestClose={() => setNoteVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border, overflow: 'hidden', padding: 20 }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 6 }}>Send a Note</Syne>
            <Sans size={13} color={t.textSub} style={{ marginBottom: 16 }}>Introduce yourself with a thoughtful note.</Sans>
            <TextInput
              value={noteText}
              onChangeText={setNoteText}
              multiline
              placeholder="Write your note..."
              placeholderTextColor={t.textDim}
              style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, minHeight: 100, textAlignVertical: 'top', padding: 14, color: t.text, fontFamily: 'DMSans_400Regular', marginBottom: 16 }}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <NeoBtn full small onPress={() => setNoteVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
              <NeoBtn full small invert onPress={() => {
                if (activeUser) sendNote(activeUser.num, noteText);
                setNoteVisible(false);
                setNoteText('');
              }} style={{ flex: 1 }}>Send</NeoBtn>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Thread Settings ───────────────────────────────── */}
      <Modal visible={prefsVisible} transparent animationType="fade" onRequestClose={() => setPrefsVisible(false)}>
        <Pressable onPress={() => setPrefsVisible(false)} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, padding: 20, paddingBottom: 40 }}>
            <View style={{ height: 4, backgroundColor: t.border, width: 40, alignSelf: 'center', marginBottom: 20, borderRadius: 2 }} />
            <View style={{ alignItems: 'center', marginBottom: 24 }}>
              <ChatAvatar initials={activeInitials} size={60} online={isOnline} t={t} />
              <Syne size={18} style={{ color: t.text, marginTop: 10 }}>{activeTitle}</Syne>
              <Sans size={12} color={t.textDim}>
                {activeType === 'group' ? `${activeGroup?.memberIds.length || 0} members` : isOnline ? 'Active now' : 'Offline'}
              </Sans>
            </View>
            <View style={{ gap: 6 }}>
              {[
                { icon: '📌', label: 'Pin Thread' },
                { icon: '🔕', label: 'Mute' },
                { icon: '📦', label: 'Archive', action: () => { setPrefsVisible(false); onBack(); } },
              ].map((item) => (
                <Pressable key={item.label} onPress={item.action || (() => setPrefsVisible(false))} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}>
                  <Text style={{ fontSize: 16 }}>{item.icon}</Text>
                  <Sans size={15} weight="600" color={t.text}>{item.label}</Sans>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ── Delete Confirm Modal ──────────────────────────── */}
      <Modal visible={!!deleteConfirm} transparent animationType="fade" onRequestClose={() => setDeleteConfirm(null)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border, overflow: 'hidden', padding: 20 }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 6 }}>Delete message?</Syne>
            <Sans size={14} color={t.textDim} style={{ marginBottom: 20 }}>This action cannot be undone.</Sans>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={() => setDeleteConfirm(null)} style={{ flex: 1, paddingVertical: 12, alignItems: 'center', backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}>
                <Sans size={14} weight="600" color={t.text}>Cancel</Sans>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (activeType !== 'user' && deleteConfirm) deleteMessage(Number(activeId), activeType, deleteConfirm.id);
                  setDeleteConfirm(null);
                }}
                style={{ flex: 1, paddingVertical: 12, alignItems: 'center', backgroundColor: '#ef4444' }}
              >
                <Sans size={14} weight="700" color="#fff">Delete</Sans>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
