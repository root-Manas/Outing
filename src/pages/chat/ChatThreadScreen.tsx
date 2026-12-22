import { ChatPhotoPreview } from '../../components/chat/ChatPhotoPreview.tsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, FlatList, Image, TextInput, Pressable, Text, Modal, NativeModules, Keyboard, Platform } from 'react-native';
import { showAppAlert } from '../../components/AppDialog.tsx';
import { getResolvedCurrentLocation, requestLocationPermissionOS } from '../../features/outings/locationService.ts';
import { GroupChatDetails } from './GroupChatDetails.tsx';
import { PlaceLink } from '../../components/PlaceLink.tsx';
import { chatLocationParts, chatPreviewText } from '../../features/chat/chatLocation.ts';
import Svg, { Path } from 'react-native-svg';
import { readMediaArea } from '../../features/media/mediaArea.ts';
import { postAreaLabel, type PostArea } from '../../features/media/postMedia.ts';
import { launchImageLibrary, type Asset } from 'react-native-image-picker';
import { chatPhotoSource, discardChatPhoto, resolvePhotoConversation, uploadChatPhoto, validatePhoto } from '../../features/chat/chatPhotoService.ts';
import { threadPreferenceKey, useThreadPreferences } from '../../features/chat/threadPreferences.ts';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.tsx';

import { Syne, Sans } from '../../components/Wordmark.tsx';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChatAvatar,
  MessageActionMenu,
} from '../../components/chat/ChatComponents.tsx';
import {
  DirectMessage,
  MessageAttachment,
  useAppStore,
  UserRef,
  stableUserIdFromUuid,
} from '../../store/appStore.ts';
import { initials as toInitials } from '../../lib/format';
import { isUuid } from '../../app/routeHelpers.ts';
import { checkTextSafetyLocal } from '../../features/moderation/contentModeration.ts';

type ThreadType = 'direct' | 'group' | 'user';
type RetryThreadType = Exclude<ThreadType, 'user'>;
type MessageDeliveryState = 'sending' | 'failed' | 'sent' | 'read';

function CloseGlyph({ color }: { color: string }) {
  return <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
    <Path d="M6 6l12 12M18 6L6 18" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>;
}

const getOwnMessageDeliveryState = (msg: DirectMessage): MessageDeliveryState | null => {
  if (msg.deleted) return null;
  if (msg.syncStatus === 'sending') return 'sending';
  if (msg.syncStatus === 'failed') return 'failed';
  if (msg.read) return 'read';
  return 'sent';
};

interface ChatThreadScreenProps {
  initialDraft?: string;
  initialDisplayName?: string;
  type: ThreadType;
  id: UserRef;
  onBack: () => void;
}

const Bubble = React.memo(function Bubble({
  msg,
  mine,
  showAvatar,
  senderName,
  avatarInitials,
  replyPreview,
  onLongPress,
  onOpenProfile,
  onRetry,
  onOpenAttachment,
  conversationId,
  viewer,
  t,
}: {
  msg: DirectMessage;
  mine: boolean;
  showAvatar: boolean;
  senderName?: string;
  avatarInitials: string;
  replyPreview?: { text: string; deleted?: boolean; sender?: string } | null;
  onLongPress: () => void;
  onOpenProfile?: () => void;
  onRetry?: () => void;
  onOpenAttachment: (attachment: MessageAttachment) => void;
  conversationId?: number;
  viewer?: string;
  t: any;
}) {
  const reactions = Object.entries(msg.reactions || {}).filter(([, u]) => u.length > 0);
  const deliveryState = mine ? getOwnMessageDeliveryState(msg) : null;
  const place = msg.deleted ? undefined : chatLocationParts(msg.text);
  const photoOnly = !msg.deleted && msg.text === 'Photo' && msg.attachments?.some(item => item.type === 'image');

  return (
    <View style={{ marginBottom: showAvatar ? 8 : 2, paddingHorizontal: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', alignItems: 'flex-end' }}>
        {!mine ? (
          showAvatar ? (
            <Pressable
              accessibilityRole={onOpenProfile ? 'button' : undefined}
              accessibilityLabel={onOpenProfile ? `View ${senderName || 'member'} profile` : undefined}
              disabled={!onOpenProfile}
              onPress={onOpenProfile}
              style={{ marginRight: 6, marginBottom: 2 }}
            >
              <ChatAvatar initials={avatarInitials} size={28} t={t} />
            </Pressable>
          ) : (
            <View style={{ width: 34 }} />
          )
        ) : null}

        <View style={{ maxWidth: '75%' }}>
          {senderName && !mine && showAvatar ? (
            <Pressable disabled={!onOpenProfile} onPress={onOpenProfile} style={{ alignSelf: 'flex-start' }}>
              <Sans size={10} weight="700" color={t.textDim} style={{ marginLeft: 12, marginBottom: 2 }}>{senderName}</Sans>
            </Pressable>
          ) : null}

          <Pressable
            onLongPress={onLongPress}
            delayLongPress={200}
            style={{
              backgroundColor: mine ? t.text : t.surface,
              borderRadius: 20,
              borderBottomRightRadius: mine ? 6 : 20,
              borderBottomLeftRadius: mine ? 20 : 6,
              paddingHorizontal: photoOnly ? 3 : 14,
              paddingVertical: photoOnly ? 3 : 9,
              ...(mine ? {} : { borderWidth: 1, borderColor: t.border }),
            }}
          >
            {replyPreview ? (
              <View style={{ borderLeftWidth: 2, borderLeftColor: mine ? `${t.bg}40` : t.textDim, paddingLeft: 8, marginBottom: 4 }}>
                {replyPreview.sender ? (
                  <Sans size={9} weight="700" color={mine ? `${t.bg}90` : t.textMute}>{replyPreview.sender}</Sans>
                ) : null}
                <Sans size={11} color={mine ? `${t.bg}70` : t.textDim} numberOfLines={1}>
                  {replyPreview.deleted ? 'Message deleted' : chatPreviewText(replyPreview.text)}
                </Sans>
              </View>
            ) : null}

            {!msg.deleted && (msg.attachments || []).map((attachment) => (
              <View key={attachment.id}><Pressable disabled={attachment.type !== 'image'} accessibilityRole={attachment.type === 'image' ? 'button' : undefined} accessibilityLabel={attachment.type === 'image' ? 'View photo' : undefined} onLongPress={onLongPress} onPress={() => onOpenAttachment(attachment)}>
                {attachment.type === 'image' && conversationId && viewer ? <ChatPhotoPreview key={`${viewer}/${conversationId}/${attachment.id}`} viewer={viewer}
                  conversationId={conversationId} attachmentId={attachment.id} color={mine ? t.bg : t.text} /> : <Sans size={13} weight="700" color={mine ? t.bg : t.text}>
                  {attachment.type === 'image' ? 'Open photo · ' : attachment.type === 'file' ? 'Document unavailable · ' : ''}{attachment.name}
                </Sans>}
                </Pressable></View>
            ))}

            {!photoOnly && (!place || place.caption) && <Sans
              size={15}
              weight="400"
              color={mine ? t.bg : t.text}
              style={msg.deleted ? { fontStyle: 'italic', opacity: 0.5 } : { lineHeight: 21 }}
            >
              {place ? place.caption : msg.text}
            </Sans>}
            {place && <PlaceLink label={place.label} coords={place} color={mine ? t.bg : t.text} />}
          </Pressable>


          <View style={{ flexDirection: 'row', alignItems: mine ? 'flex-end' : 'flex-start', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 4, marginTop: 2, paddingHorizontal: 4 }}>
            <Sans size={9} color={t.textDim}>
              {msg.time}{msg.edited ? ' · edited' : ''}
            </Sans>
            {mine && !msg.deleted && deliveryState ? (
              deliveryState === 'failed' ? (
                <Pressable onPress={onRetry} hitSlop={6}>
                  <Sans size={9} color={t.danger}>Failed · Tap to retry</Sans>
                </Pressable>
              ) : (
                <Sans size={9} color={t.textDim}>
                  {deliveryState === 'sending' ? 'Sending…' : deliveryState === 'read' ? 'Seen' : 'Sent'}
                </Sans>
              )
            ) : null}
          </View>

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

export function ChatThreadScreen({ type, id, onBack, initialDraft, initialDisplayName }: ChatThreadScreenProps) {
  const { t } = useTheme();
  const inputRef = useRef<TextInput>(null);
  const isFocused = useIsFocused();

  const currentUserId = useAppStore((s) => s.currentUserId);
  const canMessageUser = useAppStore((s) => s.canMessageUser);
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
  const navigation = useNavigation<any>();

  const [activeType, setActiveType] = useState<ThreadType>(type);
  const [activeId, setActiveId] = useState(id);
  const [input, setInput] = useState(initialDraft || '');
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [editMessageId, setEditMessageId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<DirectMessage | null>(null);
  const [groupDetailsVisible, setGroupDetailsVisible] = useState(false);
  const [prefsVisible, setPrefsVisible] = useState(false);
  const frame = useRef<View>(null);
  const keyboardTop = useRef<number | null>(null);
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);
  const measureKeyboardOverlap = useCallback(() => {
    frame.current?.measureInWindow((_x, y, _width, height) => {
      const top = keyboardTop.current;
      if (mounted.current) setKeyboardOverlap(top === null ? 0 : Math.max(0, y + height - top));
    });
  }, []);
  const [deleteConfirm, setDeleteConfirm] = useState<DirectMessage | null>(null);
  const [draftAttachment, setDraftAttachment] = useState<{ type: 'image'; asset: Asset; area?: PostArea; locating?: boolean } | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ viewer: string; area?: PostArea; source: Awaited<ReturnType<typeof chatPhotoSource>> }>();
  const [sendingAttachment, setSendingAttachment] = useState(false);
  const attachmentSendInFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const sessionUid = useAppStore((state) => state.session?.user?.id);
  const [locating, setLocating] = useState(false);
  const [attachMenuVisible, setAttachMenuVisible] = useState(false);
  const [draftPlace, setDraftPlace] = useState<{ latitude: number; longitude: number; label: string } | null>(null);
  const picking = useRef(false);
  const validUserThreadUid = type === 'user' && typeof id === 'string' && isUuid(id) ? id.trim() : '';
  const invalidUserThread = type === 'user' && !validUserThreadUid;

  const toggleAttachMenu = useCallback(() => {
    Keyboard.dismiss();
    setAttachMenuVisible(open => !open);
  }, []);


  useEffect(() => {
    if (Platform.OS === 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', event => {
      keyboardTop.current = event.endCoordinates.screenY;
      measureKeyboardOverlap();
    });
    const change = Keyboard.addListener('keyboardWillChangeFrame', event => {
      keyboardTop.current = event.endCoordinates.screenY;
      measureKeyboardOverlap();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
      setKeyboardOverlap(0);
    });
    return () => { show.remove(); change.remove(); hide.remove(); };
  }, [measureKeyboardOverlap]);
  useEffect(() => {
    if (type === 'user') {
      if (!validUserThreadUid) {
        setActiveType('user');
        setActiveId(id);
        return;
      }
      const targetUserId = stableUserIdFromUuid(validUserThreadUid);
      let directId = openDirectConversation(targetUserId, undefined, validUserThreadUid);
      if (directId <= 0) {
        directId = createDirectConversation(targetUserId, undefined, validUserThreadUid);
      }
      if (directId > 0) { setActiveType('direct'); setActiveId(directId); }
      else { setActiveType('user'); setActiveId(validUserThreadUid); }
    } else {
      setActiveType(type);
      setActiveId(id);
    }
  }, [type, id, openDirectConversation, createDirectConversation, validUserThreadUid]);

  const getNumericUserId = useCallback((uid: UserRef) => (
    typeof uid === 'number' ? uid : (isUuid(uid) ? stableUserIdFromUuid(uid) : 0)
  ), []);

  const getPerson = useCallback((userId: UserRef) => {
    const num = getNumericUserId(userId);
    if (typeof userId === 'string' && !isUuid(userId)) return { id: userId, num, name: 'Member', avatar: '👤' };
    if (String(userId) === String(currentUserId)) return { id: userId, num, name: 'You', avatar: 'YOU' };
    const name = chatGroups.find(group => group.id === Number(activeId))?.memberNames?.[num]
      || directConversations.find(conv => conv.userId === num)?.displayName
      || (validUserThreadUid && String(userId) === String(num) || userId === validUserThreadUid ? initialDisplayName : undefined);
    return { id: userId, num, name: name || 'Member', avatar: name?.trim().slice(0, 1).toUpperCase() || 'M' };
  }, [activeId, chatGroups, currentUserId, directConversations, getNumericUserId, initialDisplayName, validUserThreadUid]);

  const recipient = useRef(validUserThreadUid || directConversations.find(c => type === 'direct' && c.id === Number(id))?.targetUserUid);
  useEffect(() => {
    recipient.current = validUserThreadUid || directConversations.find(c => type === 'direct' && c.id === Number(id))?.targetUserUid;
  }, [validUserThreadUid, directConversations, type, id]);
  const activeDirect = activeType === 'direct'
    ? directConversations.find(c => recipient.current ? c.targetUserUid === recipient.current : c.id === Number(activeId))
    : null;
  const activeGroup = activeType === 'group'
    ? chatGroups.find((g) => g.id === Number(activeId))
    : null;
  const threadId = activeGroup?.id ?? activeDirect?.id;
  const account = useAppStore((state) => state.session?.user?.id ?? String(state.currentUserId));
  const preferenceId = activeGroup?.backendGroupId ?? activeDirect?.targetUserUid ?? activeDirect?.userId ?? threadId;
  const preferenceKey = activeType !== 'user' && preferenceId !== undefined
    ? threadPreferenceKey(account, activeType, preferenceId)
    : undefined;
  const prefs = useThreadPreferences((state) => preferenceKey ? state.threads[preferenceKey] : undefined);
  const togglePreference = useThreadPreferences((state) => state.toggle);
  const threadMessages = activeGroup?.messages ?? activeDirect?.messages;
  const newestMessage = threadMessages?.[threadMessages.length - 1];
  const newestMessageId = newestMessage?.id;
  useEffect(() => {
    if (isFocused && threadId !== undefined && activeType !== 'user') {
      markConversationRead(threadId, activeType);
    }
  }, [activeType, isFocused, markConversationRead, threadId, newestMessageId]);
  const activeUser = activeType === 'user' && validUserThreadUid
    ? getPerson(validUserThreadUid)
    : (activeDirect ? getPerson(activeDirect.userId) : null);

  const canDM = invalidUserThread ? false : (activeUser ? canMessageUser(activeUser.num) : true);
  const messages = useMemo(
    () => (activeType === 'group' ? (activeGroup?.messages || []) : (activeDirect?.messages || [])),
    [activeDirect?.messages, activeGroup?.messages, activeType],
  );

  const reversed = useMemo(() => [...messages].reverse(), [messages]);

  const messageMap = useMemo(() => messages.reduce<Record<number, DirectMessage>>((acc, m) => { acc[m.id] = m; return acc; }, {}), [messages]);

  const activeTitle = activeType === 'group' ? (activeGroup?.name || 'Group Chat') : (activeUser?.name || 'Chat');
  const activeInitials = activeType === 'group' ? toInitials(activeTitle) : (activeUser?.avatar || '??');
  const activeThreadType: RetryThreadType | null = activeType === 'direct' || activeType === 'group' ? activeType : null;
  const directTargetUid = activeType === 'group'
    ? undefined
    : (activeDirect?.targetUserUid || validUserThreadUid || recipient.current);
  const memberUidByNum = useMemo(() => {
    const map = new Map<number, string>();
    for (const uid of activeGroup?.memberUserUids || []) {
      map.set(stableUserIdFromUuid(uid), uid);
    }
    return map;
  }, [activeGroup?.memberUserUids]);
  const openUserProfile = useCallback((uid?: string, numericId?: number) => {
    if (uid && isUuid(uid)) {
      navigation.navigate('UserDetails', { userUid: uid });
      return;
    }
    if (numericId && numericId > 0) {
      navigation.navigate('UserDetails', { userId: numericId });
    }
  }, [navigation]);

  const backendId = activeGroup?.backendConversationId ?? activeDirect?.backendConversationId;
  const targetUid = activeDirect?.targetUserUid ?? validUserThreadUid;

  const areaRevision = useRef(0);
  const draftPhotoUri = draftAttachment?.type === 'image' ? draftAttachment.asset.uri : undefined;
  useEffect(() => () => { if (draftPhotoUri) NativeModules.OutingPostMedia.discard(draftPhotoUri); }, [draftPhotoUri]);
  const setPhotoArea = async (uri: string) => {
    const revision = ++areaRevision.current;
    const area = await readMediaArea().catch(() => undefined);
    if (!mounted.current || areaRevision.current !== revision) return;
    setDraftAttachment(current => current?.type === 'image' && current.asset.uri === uri
      ? { ...current, area, locating: false } : current);
  };

  const pickPhoto = async () => {
    if (picking.current) return;
    picking.current = true;
    setAttachMenuVisible(false);
    try {
      const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, assetRepresentationMode: 'compatible' });
      if (result.didCancel) return;
      const asset = result.assets?.[0];
      if (result.errorCode || !asset) throw new Error('Could not select a photo.');
      if (!asset.uri) throw Error('Could not read the photo.');
      const uri: string = await NativeModules.OutingPostMedia.prepare(asset.uri, 'image', 'Original');
      if (!mounted.current) { NativeModules.OutingPostMedia.discard(uri); return; }
      const prepared = { uri, type: 'image/jpeg', fileName: 'photo.jpg' };
      validatePhoto(prepared);
      setDraftAttachment({ type: 'image', asset: prepared, locating: true });
      void setPhotoArea(uri);
    } catch (error) {
      showAppAlert(error instanceof Error ? error.message : 'Could not select a photo.');
    } finally {
      picking.current = false;
    }
  };

  const openAttachment = useCallback(async (attachment: MessageAttachment) => {
    const stillOpen = () => mounted.current && useAppStore.getState().session?.user?.id === sessionUid;
    try {
      const conversation = await resolvePhotoConversation(backendId, targetUid);
      if (attachment.type !== 'image' || !sessionUid) return;
      const source = await chatPhotoSource(conversation, attachment.id, sessionUid);
      if (stillOpen()) setPhotoPreview({viewer: sessionUid, source, area: attachment.area});
    } catch (error) {
      if (stillOpen()) showAppAlert(error instanceof Error ? error.message : 'This attachment is unavailable.');
    }
  }, [backendId, targetUid, sessionUid]);

  const onSend = async () => {
    if ((!input.trim() && !draftAttachment && !draftPlace) || locating || attachmentSendInFlight.current) return;
    if (editMessageId && activeThreadType) {
      attachmentSendInFlight.current = true;
      setSendingAttachment(true);
      const result = await editMessage(threadId ?? Number(activeId), activeThreadType, editMessageId, input);
      attachmentSendInFlight.current = false;
      if (!mounted.current) return;
      setSendingAttachment(false);
      if (result !== 'updated') {
        showAppAlert('Could not edit this message');
        return;
      }
      setInput('');
      setEditMessageId(null);
      return;
    }

    let attachment: MessageAttachment | undefined;
    let attachmentConversation: number | undefined;
    let queued = false;
    try {
      const content = draftPlace
        ? [input.trim(), draftPlace.label, `https://www.google.com/maps?q=${draftPlace.latitude},${draftPlace.longitude}`].filter(Boolean).join('\n')
        : input.trim() || 'Photo';
      if (content.length > 2000) throw new Error('Shorten the message before sending.');
      const msgCheck = checkTextSafetyLocal(content);
      if (!msgCheck.allowed) throw new Error(msgCheck.reason || 'This message violates community guidelines.');
      if (draftAttachment) {
        attachmentSendInFlight.current = true;
        setSendingAttachment(true);
        attachmentConversation = await resolvePhotoConversation(backendId, targetUid);
        if (!mounted.current || useAppStore.getState().session?.user?.id !== sessionUid) return;
        attachment = await uploadChatPhoto(attachmentConversation, draftAttachment.asset);
        if (draftAttachment.type === 'image' && draftAttachment.area) attachment.area = draftAttachment.area;
        if (!mounted.current || useAppStore.getState().session?.user?.id !== sessionUid) return;
      }
      const options = { replyToId: replyToId || undefined, attachments: attachment ? [attachment] : undefined };
      const idToSend = activeType === 'user'
        ? createDirectConversation(stableUserIdFromUuid(validUserThreadUid), undefined, validUserThreadUid)
        : threadId ?? Number(activeId);
      if (idToSend <= 0) throw new Error('Could not open this conversation.');
      const send = activeType === 'group' ? sendGroupMessage : sendDirectMessage;
      if (send(idToSend, content, undefined, options) !== 'sent') throw new Error('Could not send this message.');
      queued = true;
      if (activeType === 'user') { setActiveType('direct'); setActiveId(idToSend); }
      setDraftAttachment(null);
      setDraftPlace(null);
      setInput('');
      setReplyToId(null);
      if (attachMenuVisible) toggleAttachMenu();
    } catch (error) {
      if (mounted.current) showAppAlert(error instanceof Error ? error.message : 'Could not send this message.');
    } finally {
      if (!queued && attachmentConversation && attachment) {
        void discardChatPhoto(attachmentConversation, attachment.id).catch(() => undefined);
      }
      attachmentSendInFlight.current = false;
      if (mounted.current) setSendingAttachment(false);
    }
  };

  const addLocation = async () => {
    if (picking.current) return;
    picking.current = true;
    setAttachMenuVisible(false);
    setLocating(true);
    try {
      if (await requestLocationPermissionOS() !== 'granted') {
        showAppAlert('Allow location access to add your location');
        return;
      }
      const { latitude, longitude, city } = await getResolvedCurrentLocation();
      if (mounted.current) setDraftPlace({latitude, longitude, label: city.trim() || 'Shared location'});
    } catch {
      showAppAlert('Could not find your location');
    } finally {
      picking.current = false;
      if (mounted.current) setLocating(false);
    }
  };

  const onDeleteMsg = useCallback((msg: DirectMessage) => {
    setDeleteConfirm(msg);
  }, []);

  const replyTarget = replyToId ? messageMap[replyToId] : undefined;

  const renderItem = useCallback(({ item: msg, index }: { item: DirectMessage; index: number }) => {
    const mine = String(msg.fromUserId) === String(currentUserId);
    const sender = getPerson(msg.fromUserId);
    const nextMsg = reversed[index + 1];
    const showAvatar = !mine && (!nextMsg || nextMsg.fromUserId !== msg.fromUserId);
    const reply = msg.replyToId ? messageMap[msg.replyToId] : undefined;

    return (
      <Bubble
        msg={msg}
        conversationId={backendId}
        viewer={sessionUid}
        mine={mine}
        showAvatar={showAvatar}
        senderName={activeType === 'group' && !mine ? sender?.name : undefined}
        avatarInitials={sender?.avatar || '?'}
        replyPreview={reply ? { text: reply.text, deleted: reply.deleted, sender: getPerson(reply.fromUserId).name } : null}
        onLongPress={() => setActionMsg(msg)}
        onOpenProfile={!mine ? () => {
          const senderUid = activeType === 'group' ? memberUidByNum.get(sender.num) : directTargetUid;
          openUserProfile(senderUid, sender.num);
        } : undefined}
        onOpenAttachment={openAttachment}
        onRetry={activeThreadType && (getOwnMessageDeliveryState(msg) === 'failed') ? () => retryMessage(threadId ?? Number(activeId), activeThreadType, msg.id) : undefined}
        t={t}
      />
    );
  }, [backendId, sessionUid, openAttachment, currentUserId, reversed, messageMap, activeType, t, getPerson, activeThreadType, retryMessage, activeId, threadId, memberUidByNum, directTargetUid, openUserProfile]);

  const keyExtractor = useCallback((m: DirectMessage) => String(m.id), []);

  const hasInput = (input.trim().length > 0 || !!draftAttachment || !!draftPlace) && !sendingAttachment && !locating;


  return (
    <View ref={frame} collapsable={false} onLayout={Platform.OS === 'ios' ? measureKeyboardOverlap : undefined} style={{ flex: 1, backgroundColor: t.bg, paddingBottom: keyboardOverlap }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: t.border, gap: 10 }}>
        <Pressable onPress={onBack} hitSlop={10} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 10, height: 10, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: t.text, transform: [{ rotate: '45deg' }] }} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={activeGroup ? 'View group details' : 'View profile'}
          onPress={() => activeGroup ? setGroupDetailsVisible(true) : openUserProfile(directTargetUid, activeUser?.num)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <ChatAvatar initials={activeInitials} size={40} photoId={activeGroup?.photoId} conversationId={backendId} t={t} />
          <View style={{ flex: 1 }}>
          <Syne size={16} style={{ color: t.text }} numberOfLines={1}>{activeTitle}</Syne>
          <Sans size={10} color={t.textDim}>
            {activeType === 'group' ? `${activeGroup?.memberIds.length || 0} members · Tap for details` : 'Direct message · Tap for profile'}
          </Sans></View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="More conversation options" onPress={() => setPrefsVisible(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Sans size={16} weight="700" color={t.text}>⋯</Sans>
        </Pressable>
      </View>

      <FlatList
        data={reversed}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        inverted
        contentContainerStyle={{ paddingVertical: 8 }}
        keyboardShouldPersistTaps="handled"
      />

      {invalidUserThread ? (
        <View style={{ borderTopWidth: 2, borderTopColor: t.border, padding: 16, backgroundColor: t.bg }}>
          <Sans size={12} color={t.textSub} style={{ textAlign: 'center' }}>
            Direct chat requires a valid user UUID. Open the profile from search to start a conversation.
          </Sans>
        </View>
      ) : (activeType === 'direct' || activeType === 'user') && !canDM ? (
        <View style={{ padding: 16, alignItems: 'center', borderTopWidth: 1, borderTopColor: t.border }}>
          <Sans size={14} color={t.textDim}>Messaging is unavailable for this account.</Sans>
        </View>
      ) : (
        <View style={{ borderTopWidth: 2, borderTopColor: t.border, backgroundColor: t.bg }}>
          {replyTarget ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, padding: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: t.border, borderLeftWidth: 3, borderLeftColor: t.accent }}>
              <View style={{ flex: 1 }}>
                <Sans size={10} weight="700" color={t.accent}>↩ Replying</Sans>
                <Sans size={12} color={t.textSub} numberOfLines={1}>{replyTarget.deleted ? 'Deleted message' : chatPreviewText(replyTarget.text)}</Sans>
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

          {attachMenuVisible ? (
            <View style={{flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 6}}>
              {([
                ['Photo', 'M3 5h18v14H3z M4 16l5-6 4 4 3-3 5 6 M16 8h.1', pickPhoto],

                ['Location', 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z', addLocation],
              ] as const).map(([label, path, action]) => (
                <Pressable key={label} accessibilityRole="button" accessibilityLabel={`Attach ${label.toLowerCase()}`} onPress={action}
                  style={({pressed}) => ({minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, borderRadius: 12, backgroundColor: pressed ? t.surfaceHigh : 'transparent'})}>
                  <Svg width={18} height={18} viewBox="0 0 24 24"><Path d={path} fill="none" stroke={t.text} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></Svg>
                  <Sans size={12} weight="700" color={t.text}>{label}</Sans>
                </Pressable>
              ))}
            </View>
          ) : null}

          {locating && <Sans size={12} color={t.textDim} style={{padding: 10}}>Finding your location…</Sans>}
          {draftPlace && <View style={{flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10}}>
            <PlaceLink label={draftPlace.label} coords={draftPlace} color={t.text} />
            <Pressable accessibilityRole="button" accessibilityLabel="Remove location" disabled={sendingAttachment} onPress={() => setDraftPlace(null)}><Sans size={12} color={t.textDim}>Remove</Sans></Pressable>
          </View>}
          {draftAttachment ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8 }}>
            {draftAttachment.type === 'image' ? <Image source={{ uri: draftAttachment.asset.uri }} style={{ width: 52, height: 52, borderRadius: 10 }} /> : null}
            {sendingAttachment && <Sans size={12} color={t.textDim}>Sending…</Sans>}
            {draftAttachment.type === 'image' && <Pressable disabled={sendingAttachment} accessibilityRole="button" accessibilityLabel={draftAttachment.area || draftAttachment.locating ? 'Remove photo location' : 'Add photo location'} style={{flex: 1, minHeight: 44, justifyContent: 'center'}} onPress={() => {
              if (draftAttachment.locating || draftAttachment.area) {
                ++areaRevision.current;
                setDraftAttachment({ ...draftAttachment, area: undefined, locating: false });
              } else if (draftAttachment.asset.uri) {
                setDraftAttachment({ ...draftAttachment, locating: true });
                void setPhotoArea(draftAttachment.asset.uri);
              }
            }}><Sans size={11} color={t.text}>{draftAttachment.locating ? 'Locating…' : draftAttachment.area ? postAreaLabel(draftAttachment.area) + ' ×' : 'Add location'}</Sans></Pressable>}
            <Pressable accessibilityRole="button" accessibilityLabel="Remove photo" disabled={sendingAttachment} onPress={() => setDraftAttachment(null)} style={{width: 44, height: 44, alignItems: 'center', justifyContent: 'center'}}><CloseGlyph color={t.text} /></Pressable>
          </View> : null}

          <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8, gap: 6 }}>
            <Pressable
              accessibilityLabel="Attachments"
              accessibilityRole="button"
              accessibilityState={{expanded: attachMenuVisible}}
              disabled={sendingAttachment || locating || !!editMessageId || !sessionUid}
              onPress={toggleAttachMenu}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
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

            <TextInput
              editable={!sendingAttachment}
              ref={inputRef}
              value={input}
              onChangeText={(text) => {
                setInput(text);
                if (attachMenuVisible) toggleAttachMenu();
              }}
              onSubmitEditing={onSend}
              accessibilityLabel="Message"
              placeholder="Message..."
              placeholderTextColor={t.textDim}
              returnKeyType="send"
              submitBehavior="submit"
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
                minHeight: 44,
                borderRadius: 22,
              }}
            />

            <Pressable
              accessibilityRole="button" accessibilityLabel="Send message"
              onPress={onSend}
              disabled={!hasInput}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: hasInput ? t.text : t.surface,
                borderWidth: 2,
                borderColor: t.border,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 1,
                opacity: hasInput ? 1 : 0.5,
              }}
            >
              <View style={{
                width: 0, height: 0,
                borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 10,
                borderLeftColor: 'transparent', borderRightColor: 'transparent',
                borderBottomColor: hasInput ? t.bg : t.textDim,
                transform: [{ rotate: '90deg' }],
                marginLeft: 2,
              }} />
            </Pressable>
          </View>
        </View>
      )}

      <MessageActionMenu
        visible={!!actionMsg}
        mine={String(actionMsg?.fromUserId) === String(currentUserId)}
        deleted={actionMsg?.deleted}
        onClose={() => setActionMsg(null)}
        onReply={() => {
          if (actionMsg && !actionMsg.deleted) { setReplyToId(actionMsg.id); setEditMessageId(null); }
        }}
        onEdit={() => {
          if (actionMsg && !actionMsg.deleted) { setAttachMenuVisible(false); setDraftPlace(null); setDraftAttachment(null); setEditMessageId(actionMsg.id); setReplyToId(null); setInput(actionMsg.text); inputRef.current?.focus(); }
        }}
        onDelete={() => { if (actionMsg) onDeleteMsg(actionMsg); }}
        onReact={(emoji) => {
          if (actionMsg && activeType !== 'user') toggleMessageReaction(threadId ?? Number(activeId), activeType, actionMsg.id, emoji);
        }}
        t={t}
      />

      {photoPreview && photoPreview.viewer === sessionUid && (
        <Modal visible animationType="none" presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setPhotoPreview(undefined)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
            <Image accessibilityLabel="Full size photo" source={photoPreview.source} resizeMethod="resize" resizeMode="contain"
              onError={() => { setPhotoPreview(undefined); showAppAlert('This photo is unavailable.'); }} style={{ flex: 1, width: '100%' }} />
            {photoPreview.area?.label && postAreaLabel(photoPreview.area) !== 'Nearby area' &&
              <PlaceLink label={postAreaLabel(photoPreview.area)} coords={photoPreview.area} color="#fff" style={{ marginLeft: 16, marginBottom: 8 }} />}
            <SafeAreaView edges={['top', 'right']} pointerEvents="box-none" style={{position: 'absolute', top: 0, right: 4}}>
              <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setPhotoPreview(undefined)}
                style={{width: 48, height: 48, alignItems: 'center', justifyContent: 'center'}}>
                <View style={{width: 32, height: 32, borderRadius: 16, backgroundColor: '#202020cc', alignItems: 'center', justifyContent: 'center'}}>
                  <CloseGlyph color="#fff" />
                </View>
              </Pressable>
            </SafeAreaView>
          </SafeAreaView>
        </Modal>
      )}

      {activeGroup && groupDetailsVisible && <GroupChatDetails key={`${sessionUid}-${activeGroup.id}`} group={activeGroup} onClose={() => setGroupDetailsVisible(false)} />}
      <Modal visible={prefsVisible} transparent animationType="none" onRequestClose={() => setPrefsVisible(false)}>
        <Pressable onPress={() => setPrefsVisible(false)} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: t.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 28 }}>
            <View style={{ height: 4, backgroundColor: t.border, width: 40, alignSelf: 'center', marginBottom: 20, borderRadius: 2 }} />
            <View style={{ alignItems: 'center', marginBottom: 24 }}>
              <ChatAvatar initials={activeInitials} photoId={activeGroup?.photoId} conversationId={backendId} size={60} t={t} />
              <Syne size={18} style={{ color: t.text, marginTop: 10 }}>{activeTitle}</Syne>
              <Sans size={12} color={t.textDim}>
                {activeType === 'group' ? `${activeGroup?.memberIds.length || 0} members` : 'Direct message'}
              </Sans>
            </View>
            <View style={{ gap: 6 }}>
              {activeGroup && <Pressable accessibilityRole="button" onPress={() => {
                setPrefsVisible(false);
                setGroupDetailsVisible(true);
              }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}>
                <Sans weight="600">Group details and members</Sans>
              </Pressable>}
              {preferenceKey && ([
                { key: 'pinned', label: prefs?.pinned ? 'Unpin thread' : 'Pin thread' },
                { key: 'muted', label: prefs?.muted ? 'Show unread badge' : 'Mute unread badge' },
              ] as const).map((item) => (
                <Pressable key={item.key} onPress={() => {
                  togglePreference(preferenceKey, item.key);
                  setPrefsVisible(false);
                }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 6 }}>
                  <Sans size={15} weight="600" color={t.text}>{item.label}</Sans>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={!!deleteConfirm} transparent animationType="none" onRequestClose={() => setDeleteConfirm(null)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: t.bg, borderRadius: 16, borderWidth: 1, borderColor: t.border, overflow: 'hidden', padding: 20 }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 6 }}>Delete message?</Syne>
            <Sans size={14} color={t.textDim} style={{ marginBottom: 20 }}>This action cannot be undone.</Sans>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
              <Pressable accessibilityRole="button" onPress={() => setDeleteConfirm(null)} style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}>
                <Sans size={14} weight="600" color={t.text}>Cancel</Sans>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const target = deleteConfirm;
                  setDeleteConfirm(null);
                  if (activeType !== 'user' && target && await deleteMessage(threadId ?? Number(activeId), activeType, target.id) !== 'deleted' && mounted.current) {
                    showAppAlert('Could not delete this message');
                  }
                }}
                accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}
              >
                <Sans size={14} weight="700" color={t.danger}>Delete</Sans>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
