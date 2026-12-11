import { useAppStore } from '../../store/appStore.ts';
import React, { useEffect, useState } from 'react';
import { View, Pressable, Text, Modal, Image } from 'react-native';
import { chatPhotoSource } from '../../features/chat/chatPhotoService.ts';
import { Syne, Sans } from '../Wordmark.tsx';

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
            backgroundColor: t.success,
            borderWidth: 2,
            borderColor: t.bg,
          }}
        />
      )}
    </View>
  );
}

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
        marginHorizontal: 16,
        marginBottom: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: 14,
        borderWidth: 2,
        borderBottomWidth: 4,
        borderColor: t.borderHi,
        backgroundColor: t.surface,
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Sans
            size={13}
            weight={unreadCount > 0 ? '600' : '400'}
            color={unreadCount > 0 ? t.text : t.textMute}
            numberOfLines={1}
            style={{ flex: 1 }}
          >
            {preview}
          </Sans>
          {unreadCount > 0 ? (
            <View
              style={{
                backgroundColor: t.invBg,
                borderRadius: 999,
                minWidth: 20,
                height: 20,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 6,
              }}
            >
              <Sans size={10} weight="700" color={t.inv}>{unreadCount}</Sans>
            </View>
          ) : null}
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${unreadCount > 0 ? 'Reply to' : 'Open'} ${name}`}
        onPress={onPress}
        style={{
          minHeight: 34,
          paddingHorizontal: 12,
          borderRadius: 8,
          borderWidth: 2,
          borderBottomWidth: 3.5,
          borderColor: t.borderHi,
          backgroundColor: unreadCount > 0 ? t.invBg : t.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Sans size={11} weight="700" color={unreadCount > 0 ? t.inv : t.text}>
          {unreadCount > 0 ? 'Reply' : 'Open'}
        </Sans>
      </Pressable>
    </Pressable>
  );
});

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
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
        <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: t.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 40 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 20 }}>
            {REACTION_SET.map((emoji) => (
              <Pressable
                key={emoji}
                accessibilityRole="button" accessibilityLabel={`React ${emoji}`}
                onPress={() => { onReact(emoji); onClose(); }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 20 }}>{emoji}</Text>
              </Pressable>
            ))}
          </View>

          <View style={{ gap: 2 }}>
            {!deleted && (
              <Pressable
                onPress={() => { onReply(); onClose(); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 6 }}
              >
                <Text style={{ fontSize: 16 }}>↩️</Text>
                <Sans size={15} weight="600" color={t.text}>Reply</Sans>
              </Pressable>
            )}
            {mine && !deleted && onEdit && (
              <Pressable
                onPress={() => { onEdit(); onClose(); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 6 }}
              >
                <Text style={{ fontSize: 16 }}>✏️</Text>
                <Sans size={15} weight="600" color={t.text}>Edit</Sans>
              </Pressable>
            )}
            {mine && !deleted && onDelete && (
              <Pressable
                onPress={() => { onDelete(); onClose(); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 6 }}
              >
                <Text style={{ fontSize: 16 }}>🗑️</Text>
                <Sans size={15} weight="600" color={t.danger}>Delete</Sans>
              </Pressable>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
