import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Text, Pressable, TextInput, Modal } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Header } from '../../components/Header';
import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import { ActTag } from '../../components/Tags';
import { sp } from '../../theme/tokens';

import { CustomPrompt } from '../../components/CustomPrompt';
import { stableUserIdFromUuid, useAppStore } from '../../store/appStore';
import { isUuid, navigateToChatThread } from '../../navigation/routeHelpers';
import { supabase } from '../../services/supabaseClient';

interface RemoteProfile {
  id: string;
  name: string;
  username: string;
  city: string;
  bio: string;
  avatarUrl: string;
  activities: string[];
}

const USER_PUBLIC_PROFILE_TTL_MS = 5 * 60 * 1000;
const userPublicProfileCache = new Map<string, { at: number; value: RemoteProfile | null }>();
const userPublicProfileInFlight = new Map<string, Promise<RemoteProfile | null>>();

export function UserDetailsScreen({ navigation, route }: any) {
  const { t } = useTheme();
  const { userId, userUid } = route.params || {};
  const profile = useAppStore((s) => s.profile);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const session = useAppStore((s) => s.session);
  const [remoteProfile, setRemoteProfile] = useState<RemoteProfile | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const routeUid = isUuid(typeof userUid === 'string' ? userUid : null) ? userUid.trim() : '';

  useEffect(() => {
    let cancelled = false;
    const uid = routeUid;
    if (!uid || uid === session?.user?.id) {
      setRemoteProfile(null);
      setLoadingRemote(false);
      return;
    }
    const cached = userPublicProfileCache.get(uid);
    if (cached && Date.now() - cached.at < USER_PUBLIC_PROFILE_TTL_MS) {
      setRemoteProfile(cached.value);
      setLoadingRemote(false);
      return;
    }

    setLoadingRemote(true);
    (async () => {
      let request = userPublicProfileInFlight.get(uid);
      if (!request) {
        request = (async () => {
          const { data, error } = await supabase.rpc('get_user_profile_public_v1', { p_user_id: uid });
          if (error || !Array.isArray(data) || data.length === 0) return null;
          const row = data[0] as any;
          return {
            id: uid,
            name: row?.name || row?.username || 'Member',
            username: row?.username || 'member',
            city: row?.city || '',
            bio: row?.bio || 'No bio yet.',
            avatarUrl: row?.avatar_url || '',
            activities: Array.isArray(row?.activities) ? row.activities : [],
          } as RemoteProfile;
        })();
        userPublicProfileInFlight.set(uid, request);
      }
      const fetched = await request;
      if (userPublicProfileInFlight.get(uid) === request) {
        userPublicProfileInFlight.delete(uid);
      }
      if (cancelled) return;
      userPublicProfileCache.set(uid, { at: Date.now(), value: fetched });
      if (userPublicProfileCache.size > 100) {
        const firstKey = userPublicProfileCache.keys().next().value;
        if (firstKey) userPublicProfileCache.delete(firstKey);
      }
      setRemoteProfile(fetched);
      setLoadingRemote(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [routeUid, session?.user?.id]);

  const derivedRemoteId = remoteProfile ? stableUserIdFromUuid(remoteProfile.id) : undefined;
  const resolvedUserId = typeof userId === 'number'
    ? userId
    : (derivedRemoteId || (routeUid ? stableUserIdFromUuid(routeUid) : currentUserId));
  const isSelfByUuid = !!userUid && userUid === session?.user?.id;
  const isSelfById = resolvedUserId === currentUserId;
  const isSelf = isSelfByUuid || isSelfById;
  const user = isSelf
    ? { id: currentUserId, name: profile.name || 'You', avatar: profile.initials || 'ME', activities: profile.activities || [], bio: profile.bio || 'This is you.', sessions: 0, skill: 'Intermediate', points: 0 }
    : remoteProfile
      ? {
          id: derivedRemoteId || resolvedUserId,
          name: remoteProfile.name,
          avatar: (remoteProfile.name || remoteProfile.username || 'U').slice(0, 2).toUpperCase(),
          activities: remoteProfile.activities || [],
          bio: remoteProfile.bio,
          sessions: 0,
          skill: remoteProfile.city ? `Based in ${remoteProfile.city}` : 'Member',
          points: 100,
        }
      : { id: resolvedUserId, name: `Member ${String(resolvedUserId).slice(0, 4)}`, avatar: '👥', activities: ['running'], bio: 'Discovering the world of sports.', sessions: 0, skill: 'Beginner', points: 100 };

  const profileVisibility = useAppStore((s) => s.profileVisibility[user.id] || 'public');
  const canMessageUser = useAppStore((s) => s.canMessageUser);
  const requestChat = useAppStore((s) => s.requestChat);
  const sendNote = useAppStore((s) => s.sendNote);
  const getFollowState = useAppStore((s) => s.getFollowState);
  const followUser = useAppStore((s) => s.followUser);
  const isFriend = useAppStore((s) => s.isFriend);
  const blockUser = useAppStore((s) => s.blockUser);
  const muteUser = useAppStore((s) => s.muteUser);
  const reportUser = useAppStore((s) => s.reportUser);

  const followState = getFollowState(user.id);
  const canMessage = canMessageUser(user.id);
  const [noteVisible, setNoteVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string }>({
    visible: false,
    title: '',
    message: '',
  });

  const relationshipLabel = useMemo(() => {
    if (isFriend(user.id)) return 'Friend';
    if (followState === 'following') return 'Following';
    if (followState === 'requested') return 'Follow Requested';
    return 'Not Connected';
  }, [followState, isFriend, user.id]);

  const onPrimaryAction = () => {
    if (!routeUid) {
      setPrompt({
        visible: true,
        title: 'Cannot open chat',
        message: 'This profile is missing a valid backend user id. Try searching the user again.',
      });
      return;
    }
    if (canMessage) {
      navigateToChatThread(navigation, routeUid);
      return;
    }
    const result = requestChat(user.id);
    if (result === 'requested') {
      setPrompt({
        visible: true,
        title: 'Chat request sent',
        message: `${user.name} will review your request to start a conversation.`,
      });
      return;
    }
    if (result === 'already') {
      setPrompt({
        visible: true,
        title: 'Request already pending',
        message: 'Your previous chat request is still pending review.',
      });
      return;
    }
    if (result === 'blocked') {
      setPrompt({
        visible: true,
        title: 'Cannot request chat',
        message: 'This user is blocked in your account safety controls.',
      });
      return;
    }
    if (result === 'self') {
      setPrompt({
        visible: true,
        title: 'No action',
        message: 'You cannot request chat with yourself.',
      });
      return;
    }
    navigateToChatThread(navigation, routeUid);
  };

  const onSendNote = () => {
    if (!routeUid) {
      setPrompt({
        visible: true,
        title: 'Cannot send note',
        message: 'This profile is missing a valid backend user id. Try searching the user again.',
      });
      return;
    }
    const status = sendNote(user.id, noteText);
    if (status === 'sent') {
      setNoteVisible(false);
      setNoteText('');
      setPrompt({
        visible: true,
        title: 'Note sent',
        message: 'Your note was shared successfully.',
      });
      return;
    }
    if (status === 'already') {
      setNoteVisible(false);
      setPrompt({
        visible: true,
        title: 'Note already sent',
        message: 'A note to this user is already pending.',
      });
      return;
    }
    if (status === 'empty') {
      setPrompt({
        visible: true,
        title: 'Note is empty',
        message: 'Write a short note before sending.',
      });
      return;
    }
    if (status === 'blocked') {
      setPrompt({
        visible: true,
        title: 'Cannot send note',
        message: 'This user is blocked in your account safety controls.',
      });
      return;
    }
    if (status === 'self') {
      setPrompt({
        visible: true,
        title: 'No action',
        message: 'You cannot send a note to yourself.',
      });
      return;
    }
    setNoteVisible(false);
    setNoteText('');
    setPrompt({
      visible: true,
      title: 'Direct message available',
      message: 'This account is already open for direct messaging.',
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        back
        onBack={() => navigation.goBack()}
        title="Profile"
        right={
          <Pressable onPress={() => setMenuVisible(true)} style={{ padding: 8 }}>
            <Text style={{ fontSize: 16, color: t.text }}>⋯</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, alignItems: 'center' }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: t.surfaceHigh, borderWidth: 3, borderColor: t.border, alignItems: 'center', justifyContent: 'center', marginBottom: sp.md, shadowColor: t.shadow, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 2 }}>
            <Syne size={32} style={{ color: t.text }}>{user.avatar}</Syne>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <Syne size={24} style={{ color: t.text }}>{user.name}</Syne>

          </View>
          <Sans size={14} color={t.textMute}>
            {loadingRemote ? 'Loading profile...' : `${user.sessions} sessions · ${user.skill}`}
          </Sans>
          <View style={{ marginTop: 8, backgroundColor: profileVisibility === 'public' ? t.surface : t.text, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: profileVisibility === 'public' ? t.border : t.text }}>
            <Sans size={10} weight="700" color={profileVisibility === 'public' ? t.textSub : t.bg}>
              {profileVisibility === 'public' ? 'Public Account' : 'Private Account'}
            </Sans>
          </View>
        </View>

        <View style={{ flexDirection: 'row', paddingVertical: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{user.sessions}</Syne>
            <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase' }}>Sessions</Sans>
          </View>
          <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{user.points}</Syne>
            <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase' }}>Points</Sans>
          </View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{relationshipLabel}</Syne>
            <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase' }}>Connection</Sans>
          </View>
        </View>

        <View style={{ flexDirection: 'row', padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, gap: sp.sm }}>
          <NeoBtn
            full
            small
            onPress={() => {
              const status = followUser(user.id);
              setPrompt({
                visible: true,
                title: status === 'requested' ? 'Follow request sent' : status === 'followed' ? 'Now following' : 'No change',
                message: status === 'already' ? 'Your relationship is already up to date.' : `Action completed for ${user.name}.`,
              });
            }}
            style={{ flex: 1 }}
          >
            {followState === 'following' ? 'Following' : followState === 'requested' ? 'Requested' : 'Follow'}
          </NeoBtn>
          <NeoBtn invert small onPress={onPrimaryAction} style={{ flex: 1 }}>
            {canMessage ? 'Message' : 'Request to Chat'}
          </NeoBtn>
        </View>

        {!canMessage ? (
          <View style={{ paddingHorizontal: sp.lg, paddingBottom: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <Pressable onPress={() => setNoteVisible(true)} style={{ borderWidth: 2, borderColor: t.border, backgroundColor: t.surface, paddingVertical: 11, alignItems: 'center' }}>
              <Sans size={12} weight="700" color={t.text}>Send a Note</Sans>
            </Pressable>
          </View>
        ) : null}

        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>About {(user.name || 'Member').split(' ')[0]}</Syne>
          <Sans size={14} color={t.textSub} style={{ lineHeight: 22 }}>{user.bio}</Sans>
        </View>

        <View style={{ padding: sp.lg }}>
          <Syne size={16} style={{ color: t.text, marginBottom: sp.sm }}>Activities</Syne>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {user.activities.map((activity) => <ActTag key={activity} id={activity} />)}
          </View>
        </View>
      </ScrollView>

      <Modal visible={noteVisible} transparent animationType="fade" onRequestClose={() => setNoteVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: sp.lg }}>
          <View style={{ backgroundColor: t.bg, borderWidth: 2, borderColor: t.border }}>
            <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <Syne size={18} style={{ color: t.text, marginBottom: 8 }}>Send a Note</Syne>
              <Sans size={13} color={t.textSub}>Introduce yourself with a short note.</Sans>
            </View>
            <View style={{ padding: sp.lg }}>
              <TextInput
                value={noteText}
                onChangeText={setNoteText}
                multiline
                placeholder="Write your note..."
                placeholderTextColor={t.textDim}
                style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, minHeight: 100, textAlignVertical: 'top', padding: sp.md, color: t.text, fontFamily: 'DMSans_400Regular', marginBottom: sp.md }}
              />
              <View style={{ flexDirection: 'row', gap: sp.sm }}>
                <NeoBtn full small onPress={() => setNoteVisible(false)} style={{ flex: 1 }}>Cancel</NeoBtn>
                <NeoBtn full small invert onPress={onSendNote} style={{ flex: 1 }}>Send</NeoBtn>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setMenuVisible(false)} />
          <View style={{ backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, padding: sp.lg, gap: 8 }}>
            <Pressable
              onPress={() => {
                const status = muteUser(user.id);
                setMenuVisible(false);
                setPrompt({
                  visible: true,
                  title: status === 'already' ? 'Already muted' : 'User muted',
                  message: 'You will see fewer interruptions from this user.',
                });
              }}
              style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={13} weight="700" color={t.text}>Mute</Sans>
            </Pressable>
            <Pressable
              onPress={() => {
                const status = blockUser(user.id);
                setMenuVisible(false);
                setPrompt({
                  visible: true,
                  title: status === 'already' ? 'Already blocked' : 'User blocked',
                  message: 'You can unblock this user later from your safety settings.',
                });
              }}
              style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={13} weight="700" color={t.text}>Block</Sans>
            </Pressable>
            <Pressable
              onPress={() => {
                reportUser(user.id);
                setMenuVisible(false);
                setPrompt({
                  visible: true,
                  title: 'User reported',
                  message: 'The report has been sent for moderation review.',
                });
              }}
              style={{ borderWidth: 2, borderColor: t.danger, paddingVertical: 12, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={13} weight="700" color={t.danger}>Report</Sans>
            </Pressable>
            <Pressable onPress={() => setMenuVisible(false)} style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, backgroundColor: t.surfaceHigh, alignItems: 'center' }}>
              <Sans size={13} weight="700" color={t.textDim}>Cancel</Sans>
            </Pressable>
          </View>
        </View>
      </Modal>

      <CustomPrompt
        visible={prompt.visible}
        title={prompt.title}
        message={prompt.message}
        primaryAction="Close"
        onPrimary={() => setPrompt((prev) => ({ ...prev, visible: false }))}
        onClose={() => setPrompt((prev) => ({ ...prev, visible: false }))}
      />
    </View>
  );
}

