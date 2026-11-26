import { useAppStore } from '../store/appStore';
import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, Text, Animated, Modal, Image } from 'react-native';
import { chatPhotoSource } from '../services/chatPhotoService';
import { Syne, Sans } from './Wordmark';

/* ─── Chat Avatar ─────────────────────────────────────────────────────────── */
function GroupPhoto({ conversationId, photoId, size }: { conversationId: number; photoId: number; size: number }) {
  const viewer = useAppStore(state => state.session?.user?.id);
  const [photo, setPhoto] = useState<{viewer: string; source: Awaited<ReturnType<typeof chatPhotoSource>>}>();
  useEffect(() => {
    if (!viewer) return;
    let current = true;
    chatPhotoSource(conversationId, photoId, viewer).then(source => {
      if (current) setPhoto({viewer,source});
    }).catch(() => {});
    return () => { current = false; };
  }, [conversationId, photoId, viewer]);
  return photo && photo.viewer === viewer ? (
    <Image source={photo.source} resizeMethod="resize" onError={() => setPhoto(undefined)}
      style={{position: 'absolute', width: size, height: size, borderRadius: size / 2}} />
  ) : null;
}

interface ChatAvatarProps {
  photoId?: number;
  conversationId?: number;
  initials: string;
  size?: number;
  online?: boolean;
  t: any;
}

export function ChatAvatar({ initials, size = 44, online, photoId, conversationId, t }: ChatAvatarProps) {
  return (
    <View style={{ width: size, height: size, position: 'relative' }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: t.surfaceHigh,
          borderWidth: 2,
          borderColor: t.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Syne size={size * 0.28} style={{ color: t.text }}>{initials}</Syne>
      </View>
      {photoId && conversationId ? <GroupPhoto key={`${conversationId}-${photoId}`} conversationId={conversationId} photoId={photoId} size={size} /> : null}
      {online && (
        <View
          style={{
            position: 'absolute',
            bottom: 1,
            right: 1,
            width: size * 0.26,
            height: size * 0.26,
            borderRadius: size * 0.13,
            backgroundColor: '#22c55e',
            borderWidth: 2,
            borderColor: t.bg,
          }}
        />
      )}
    </View>
  );
}

/* ─── Date Separator ──────────────────────────────────────────────────────── */
export function DateSeparator({ label, t }: { label: string; t: any }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 16 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
      <View
        style={{
          paddingHorizontal: 12,
          paddingVertical: 4,
          backgroundColor: t.surface,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: t.border,
          marginHorizontal: 8,
        }}
      >
        <Sans size={10} weight="600" color={t.textDim}>{label}</Sans>
      </View>
      <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
    </View>
  );
}

export function getDateLabel(timestamp: string): string {
  const now = new Date();
  // Try to parse "HH:mm" or "Today" etc. from time strings
  // For mock data, times are like "10:30 AM", "Yesterday", etc.
  if (!timestamp) return '';
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  // Mock data uses simple time strings — group by "Today" for now
  return 'Today';
}

/* ─── Typing Indicator ────────────────────────────────────────────────────── */
export function TypingIndicator({ name, t }: { name: string; t: any }) {
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animate = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(dot, { toValue: -4, duration: 250, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0, duration: 250, useNativeDriver: true }),
        ]),
      );
    const a1 = animate(dot1, 0);
    const a2 = animate(dot2, 150);
    const a3 = animate(dot3, 300);
    a1.start();
    a2.start();
    a3.start();
    return () => { a1.stop(); a2.stop(); a3.stop(); };
  }, [dot1, dot2, dot3]);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8 }}>
      <ChatAvatar initials={name.slice(0, 2).toUpperCase()} size={28} t={t} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 3,
          backgroundColor: t.surface,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: t.border,
          paddingHorizontal: 14,
          paddingVertical: 10,
        }}
      >
        {[dot1, dot2, dot3].map((dot, i) => (
          <Animated.View
            key={i}
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: t.textDim,
              transform: [{ translateY: dot }],
            }}
          />
        ))}
      </View>
    </View>
  );
}

/* ─── Message Bubble ──────────────────────────────────────────────────────── */
interface MessageBubbleProps {
  text: string;
  time: string;
  mine: boolean;
  deleted?: boolean;
  edited?: boolean;
  senderName?: string;
  replyPreview?: { text: string; deleted?: boolean; senderName?: string } | null;
  attachments?: Array<{ id: number; type: string; name: string }>;
  reactions?: Array<[string, number[]]>;
  showAvatar?: boolean;
  avatarInitials?: string;
  onLongPress?: () => void;
  onReaction?: (emoji: string) => void;
  t: any;
}

export const MessageBubble = React.memo(function MessageBubble({
  text,
  time,
  mine,
  deleted,
  edited,
  senderName,
  replyPreview,
  attachments,
  reactions,
  showAvatar,
  avatarInitials,
  onLongPress,
  onReaction,
  t,
}: MessageBubbleProps) {
  return (
    <View style={{ flexDirection: 'row', alignItems: mine ? 'flex-end' : 'flex-start', marginBottom: 4, paddingHorizontal: 12 }}>
      {/* Avatar for other's messages */}
      {!mine && showAvatar ? (
        <View style={{ marginRight: 8, marginBottom: 4, alignSelf: 'flex-end' }}>
          <ChatAvatar initials={avatarInitials || '?'} size={30} t={t} />
        </View>
      ) : !mine ? (
        <View style={{ width: 38 }} />
      ) : null}

      <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {/* Sender name for group messages */}
        {senderName && !mine ? (
          <Sans size={10} weight="700" color={t.textMute} style={{ marginBottom: 2, marginLeft: 12 }}>{senderName}</Sans>
        ) : null}

        <Pressable
          onLongPress={onLongPress}
          style={{
            backgroundColor: mine ? t.text : t.surface,
            borderWidth: mine ? 0 : 1,
            borderColor: t.border,
            borderRadius: 18,
            borderBottomRightRadius: mine ? 4 : 18,
            borderBottomLeftRadius: mine ? 18 : 4,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          {/* Reply preview */}
          {replyPreview ? (
            <View
              style={{
                borderLeftWidth: 3,
                borderLeftColor: mine ? `${t.bg}50` : t.textDim,
                paddingLeft: 8,
                marginBottom: 6,
                opacity: 0.8,
              }}
            >
              {replyPreview.senderName ? (
                <Sans size={10} weight="700" color={mine ? t.bg : t.textSub}>{replyPreview.senderName}</Sans>
              ) : null}
              <Sans size={11} color={mine ? `${t.bg}90` : t.textSub} numberOfLines={1}>
                {replyPreview.deleted ? 'Message deleted' : replyPreview.text}
              </Sans>
            </View>
          ) : null}

          {/* Attachments */}
          {(attachments || []).map((item) => (
            <View key={`att-${item.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 }}>
              <Text style={{ fontSize: 12 }}>
                {item.type === 'image' ? '🖼️' : item.type === 'voice' ? '🎤' : '📎'}
              </Text>
              <Sans size={11} color={mine ? `${t.bg}90` : t.textDim}>{item.name}</Sans>
            </View>
          ))}

          {/* Message text */}
          <Sans
            size={14}
            weight="400"
            color={mine ? t.bg : t.text}
            style={deleted ? { fontStyle: 'italic', opacity: 0.6 } : { lineHeight: 20 }}
          >
            {text}
          </Sans>

          {/* Time + edited indicator */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 }}>
            <Sans size={9} color={mine ? `${t.bg}60` : t.textDim}>
              {time}{edited ? ' · edited' : ''}
            </Sans>
            {mine && !deleted ? (
              <Sans size={9} color={`${t.bg}60`}>Seen</Sans>
            ) : null}
          </View>
        </Pressable>

        {/* Reactions */}
        {reactions && reactions.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: 4, marginTop: 2, paddingHorizontal: 4 }}>
            {reactions.map(([emoji, users]) => (
              <Pressable
                key={emoji}
                onPress={() => onReaction?.(emoji)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 2,
                  backgroundColor: t.surface,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: t.border,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                }}
              >
                <Text style={{ fontSize: 12 }}>{emoji}</Text>
                <Sans size={10} weight="600" color={t.textSub}>{users.length}</Sans>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
});

/* ─── Thread Row ──────────────────────────────────────────────────────────── */
interface ThreadRowProps {
  photoId?: number;
  conversationId?: number;
  name: string;
  avatar: string;
  preview: string;
  time: string;
  unreadCount: number;
  pinned?: boolean;
  muted?: boolean;
  online?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  t: any;
}

export const ThreadRow = React.memo(function ThreadRow({ name, avatar, preview, time, unreadCount, pinned, muted, online, photoId, conversationId, onPress, onLongPress, t }: ThreadRowProps) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 14,
      }}
    >
      <ChatAvatar initials={avatar} photoId={photoId} conversationId={conversationId} size={52} online={online} t={t} />

      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 }}>
          {pinned ? <Text style={{ fontSize: 10 }}>📌</Text> : null}
          <Syne size={14} style={{ color: t.text, flex: 1 }} numberOfLines={1}>{name}</Syne>
          {muted ? <Text style={{ fontSize: 10 }}>🔕</Text> : null}
          <Sans size={11} color={unreadCount > 0 ? t.text : t.textDim}>{time}</Sans>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Sans
            size={13}
            weight={unreadCount > 0 ? '600' : '400'}
            color={unreadCount > 0 ? t.text : t.textDim}
            numberOfLines={1}
            style={{ flex: 1 }}
          >
            {preview}
          </Sans>
          {unreadCount > 0 ? (
            <View
              style={{
                backgroundColor: t.text,
                borderRadius: 999,
                minWidth: 20,
                height: 20,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 6,
                marginLeft: 8,
              }}
            >
              <Sans size={10} weight="700" color={t.bg}>{unreadCount}</Sans>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

/* ─── Message Action Menu ─────────────────────────────────────────────────── */
interface MessageActionMenuProps {
  visible: boolean;
  mine: boolean;
  deleted?: boolean;
  onClose: () => void;
  onReply: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onReact: (emoji: string) => void;
  t: any;
}

const REACTION_SET = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🙏'];

export function MessageActionMenu({ visible, mine, deleted, onClose, onReply, onEdit, onDelete, onReact, t }: MessageActionMenuProps) {
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
        <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: t.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 40 }}>
          {/* Reactions row */}
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 20 }}>
            {REACTION_SET.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => { onReact(emoji); onClose(); }}
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 21,
                  backgroundColor: t.surface,
                  borderWidth: 1,
                  borderColor: t.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 20 }}>{emoji}</Text>
              </Pressable>
            ))}
          </View>

          {/* Actions */}
          <View style={{ gap: 2 }}>
            {!deleted && (
              <Pressable
                onPress={() => { onReply(); onClose(); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12 }}
              >
                <Text style={{ fontSize: 16 }}>↩️</Text>
                <Sans size={15} weight="600" color={t.text}>Reply</Sans>
              </Pressable>
            )}
            {mine && !deleted && onEdit && (
              <Pressable
                onPress={() => { onEdit(); onClose(); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12 }}
              >
                <Text style={{ fontSize: 16 }}>✏️</Text>
                <Sans size={15} weight="600" color={t.text}>Edit</Sans>
              </Pressable>
            )}
            {mine && !deleted && onDelete && (
              <Pressable
                onPress={() => { onDelete(); onClose(); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12 }}
              >
                <Text style={{ fontSize: 16 }}>🗑️</Text>
                <Sans size={15} weight="600" color="#ef4444">Delete</Sans>
              </Pressable>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

