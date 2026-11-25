import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Text, Pressable, TextInput, Modal, Linking, Image } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Header } from '../../components/Header';
import { Syne, Sans } from '../../components/Wordmark';
import { NeoBtn } from '../../components/NeoBtn';
import { ActTag } from '../../components/Tags';
import { sp } from '../../theme/tokens';

import { CustomPrompt } from '../../components/CustomPrompt';
import { stableUserIdFromUuid, useAppStore } from '../../store/appStore';
import { isUuid, navigateToChatThread } from '../../navigation/routeHelpers';
import { applySocialAction } from '../../services/socialService';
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

const userPublicProfileInFlight = new Map<string, Promise<RemoteProfile | null>>();

export function UserDetailsScreen({ navigation, route }: any) {
  const viewerUid = useAppStore((state) => state.session?.user?.id);
  const { userUid, userId } = route.params || {};
  return <UserProfile key={JSON.stringify([viewerUid, userUid, userId])} navigation={navigation} route={route} viewerUid={viewerUid} />;
}

function UserProfile({ navigation, route, viewerUid }: any) {
  const { t } = useTheme();
  const { userId, userUid } = route.params || {};
  const profile = useAppStore((s) => s.profile);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const [remoteProfile, setRemoteProfile] = useState<RemoteProfile | null>(null);
  const routeUid = isUuid(typeof userUid === 'string' ? userUid : null) ? userUid.trim() : '';

  const [loadingRemote, setLoadingRemote] = useState(!!routeUid && routeUid !== viewerUid);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const uid = routeUid;
    if (!uid || uid === viewerUid) {
      setRemoteProfile(null);
      setLoadingRemote(false);
      return;
    }
    const cacheKey = JSON.stringify([viewerUid, uid]);
    setLoadingRemote(true);
    setLoadFailed(false);
    (async () => {
      let request = userPublicProfileInFlight.get(cacheKey);
      if (!request) {
        request = (async () => {
          const { data, error } = await supabase.rpc('get_user_profile_public_v1', { p_user_id: uid });
          if (error) throw error;
          if (!Array.isArray(data) || data.length === 0) return null;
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
        userPublicProfileInFlight.set(cacheKey, request);
      }
      try {
        const fetched = await request;
        if (cancelled) return;
        setRemoteProfile(fetched);
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (userPublicProfileInFlight.get(cacheKey) === request) {
          userPublicProfileInFlight.delete(cacheKey);
        }
        if (!cancelled) setLoadingRemote(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [routeUid, viewerUid, attempt]);

  const derivedRemoteId = remoteProfile ? stableUserIdFromUuid(remoteProfile.id) : undefined;
  const resolvedUserId = routeUid ? stableUserIdFromUuid(routeUid) : (typeof userId === 'number' ? userId : currentUserId);
  const isSelf = routeUid ? routeUid === viewerUid : resolvedUserId === currentUserId;
  const user = isSelf
    ? { id: currentUserId, name: profile.name || 'You', avatar: profile.initials || 'ME', activities: profile.activities || [], bio: profile.bio || 'This is you.', sessions: profile.sessions, skill: profile.skill, points: profile.points }
    : remoteProfile
      ? {
          id: derivedRemoteId || resolvedUserId,
          name: remoteProfile.name,
          avatar: (remoteProfile.name || remoteProfile.username || 'U').slice(0, 2).toUpperCase(),
          activities: remoteProfile.activities || [],
          bio: remoteProfile.bio,
          sessions: null,
          skill: remoteProfile.city ? `Based in ${remoteProfile.city}` : 'Member',
          points: null,
        }
      : { id: resolvedUserId, name: `Member ${String(resolvedUserId).slice(0, 4)}`, avatar: '👥', activities: [], bio: '', sessions: null, skill: 'Member', points: null };

  const profileVisibility = useAppStore((s) => s.profileVisibility[user.id] || 'public');
  const canMessageUser = useAppStore((s) => s.canMessageUser);
  const requestChat = useAppStore((s) => s.requestChat);
  const sendNote = useAppStore((s) => s.sendNote);
  const followState = useAppStore(s => s.getFollowState(user.id));
  const blocked = useAppStore(s => s.blockedUsers.includes(user.id));
  const [changing, setChanging] = useState(false);
  const isFriend = useAppStore((s) => s.isFriend);
  const muteUser = useAppStore((s) => s.muteUser);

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

  if (routeUid && !isSelf && !remoteProfile) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Header back onBack={() => navigation.goBack()} title="Profile" />
        <View style={{ alignItems: 'center', padding: sp.lg, gap: sp.md }}>
          <Sans size={14} color={t.textSub}>{loadingRemote ? 'Loading profile...' : loadFailed ? 'Could not load this profile.' : 'Profile unavailable.'}</Sans>
          {loadFailed && !loadingRemote ? <NeoBtn small onPress={() => setAttempt((value) => value + 1)}>Retry</NeoBtn> : null}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        back
        onBack={() => navigation.goBack()}
        title="Profile"
        right={!isSelf &&
          <Pressable onPress={() => setMenuVisible(true)} style={{ padding: 8 }}>
            <Text style={{ fontSize: 16, color: t.text }}>⋯</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={{ padding: sp.lg, borderBottomWidth: 1, borderBottomColor: t.border, alignItems: 'center' }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: t.surfaceHigh, borderWidth: 3, borderColor: t.border, alignItems: 'center', justifyContent: 'center', marginBottom: sp.md, shadowColor: t.shadow, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 2 }}>
              {(remoteProfile?.avatarUrl || (isSelf && profile.avatarUrl)) ? (
              <Image source={{ uri: remoteProfile?.avatarUrl || profile.avatarUrl }} style={{ width: '100%', height: '100%', borderRadius: 42 }} />
            ) : <Syne size={32} style={{ color: t.text }}>{user.avatar}</Syne>}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <Syne size={24} style={{ color: t.text }}>{user.name}</Syne>

          </View>
          <Sans size={14} color={t.textMute}>
            {user.skill}
          </Sans>
          <View style={{ marginTop: 8, backgroundColor: profileVisibility === 'public' ? t.surface : t.text, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: profileVisibility === 'public' ? t.border : t.text }}>
            <Sans size={10} weight="700" color={profileVisibility === 'public' ? t.textSub : t.bg}>
              {profileVisibility === 'public' ? 'Public Account' : 'Private Account'}
            </Sans>
          </View>
        </View>

        <View style={{ flexDirection: 'row', paddingVertical: sp.md, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{user.sessions ?? '—'}</Syne>
            <Sans size={11} color={t.textDim} style={{ textTransform: 'uppercase' }}>Sessions</Sans>
          </View>
          <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: t.border }}>
            <Syne size={18} style={{ color: t.text, marginBottom: 2 }}>{user.points ?? '—'}</Syne>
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
            disabled={changing || isSelf || !routeUid || blocked}
            onPress={async () => {
              setChanging(true);
              const action = followState === 'following' ? 'unfollow' : 'follow';
              const saved = await applySocialAction(viewerUid, routeUid, action);
              setChanging(false);
              if (!saved) setPrompt({ visible: true, title: 'Update failed', message: 'Your follow status could not be changed.' });
            }}
            style={{ flex: 1 }}
          >
            {followState === 'following' ? 'Following' : followState === 'requested' ? 'Requested' : 'Follow'}
          </NeoBtn>
          <NeoBtn invert small disabled={isSelf || blocked || !routeUid} onPress={onPrimaryAction} style={{ flex: 1 }}>
            {blocked ? 'Blocked' : canMessage ? 'Message' : 'Request to Chat'}
          </NeoBtn>
        </View>

        {!canMessage && !blocked && !isSelf ? (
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
              disabled={changing || !routeUid}
              onPress={async () => {
                setChanging(true);
                const saved = await applySocialAction(viewerUid, routeUid, blocked ? 'unblock' : 'block');
                setChanging(false);
                setMenuVisible(false);
                if (!saved) setPrompt({ visible: true, title: 'Update failed', message: 'Your block settings could not be changed.' });
              }}
              style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={13} weight="700" color={t.text}>{blocked ? 'Unblock' : 'Block'}</Sans>
            </Pressable>
            <Pressable
              onPress={async () => {
                setMenuVisible(false);
                try {
                  const subject = encodeURIComponent(`Report member ${user.name}`);
                  const body = encodeURIComponent(`Member: ${routeUid || user.id}\nWhat happened?\n`);
                  await Linking.openURL(`mailto:support@outing.app?subject=${subject}&body=${body}`);
                } catch {
                  setPrompt({ visible: true, title: 'Could not open email', message: 'Contact support@outing.app to report this member.' });
                }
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

