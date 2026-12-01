import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Header } from '../../components/Header.tsx';
import { Sans } from '../../components/Wordmark.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { ProfileContent } from '../../components/profile/ProfileContent.tsx';
import { ProfileIdentity } from '../../components/profile/ProfileIdentity.tsx';
import { sp } from '../../theme/tokens.ts';

import { CustomPrompt } from '../../components/CustomPrompt.tsx';
import { normalizeMediaUrl, stableUserIdFromUuid, useAppStore } from '../../store/appStore.ts';
import { isUuid, navigateToChatThread } from '../../app/routeHelpers.ts';
import { applySocialAction } from '../../features/people/socialService.ts';
import { profileSummary, type ProfileSummary } from '../../features/profile/profileContent.ts';
import { supabase } from '../../lib/supabaseClient.ts';

interface RemoteProfile {
  id: string;
  name: string;
  username: string;
  city: string;
  bio: string;
  avatarUrl: string;
  activities: string[];
  summary: ProfileSummary | null;
}

const userPublicProfileInFlight = new Map<string, Promise<RemoteProfile | null>>();

export function UserDetailsScreen({ navigation, route }: any) {
  const focused = useIsFocused();
  const viewerUid = useAppStore((state) => state.session?.user?.id);
  const { userUid, userId } = route.params || {};
  return <UserProfile key={JSON.stringify([viewerUid, userUid, userId])} navigation={navigation} route={route} viewerUid={viewerUid} focused={focused} />;
}

function UserProfile({ navigation, route, viewerUid, focused }: any) {
  const { t } = useTheme();
  const { userId, userUid } = route.params || {};
  const profile = useAppStore((s) => s.profile);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const [remoteProfile, setRemoteProfile] = useState<RemoteProfile | null>(null);
  const routeUid = isUuid(typeof userUid === 'string' ? userUid : null) ? userUid.trim() : '';

  const resolvedUserId = routeUid ? stableUserIdFromUuid(routeUid) : (typeof userId === 'number' ? userId : currentUserId);
  const blocked = useAppStore(s => s.blockedUsers.includes(resolvedUserId));
  const [loadingRemote, setLoadingRemote] = useState(!!routeUid && routeUid !== viewerUid);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const uid = routeUid;
    if (!focused) {
      setLoadingRemote(true);
      return;
    }
    if (blocked || !uid || uid === viewerUid) {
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
          let summary: ProfileSummary | null = null;
          let row;
          try {
            summary = await profileSummary(uid);
            row = summary;
          } catch (error) {
            if ((error as {code?:string})?.code !== 'PGRST202') throw error;
            const legacy = await supabase.rpc('get_user_profile_public_v1', {p_user_id:uid});
            if (legacy.error) throw legacy.error;
            row = Array.isArray(legacy.data) ? legacy.data[0] : null;
          }
          if (!row) return null;
          return {
            id: uid, summary,
            name: row?.name || row?.username || 'Member',
            username: row?.username || '',
            city: row?.city || '',
            bio: row?.bio || '',
            avatarUrl: normalizeMediaUrl(row.avatar_url),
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
        if (!cancelled) { setRemoteProfile(null); setLoadFailed(true); }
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
  }, [focused, routeUid, viewerUid, attempt, blocked]);

  const derivedRemoteId = remoteProfile ? stableUserIdFromUuid(remoteProfile.id) : undefined;
  const isSelf = routeUid ? routeUid === viewerUid : resolvedUserId === currentUserId;
  const user = { id: isSelf ? currentUserId : derivedRemoteId || resolvedUserId,
    name: isSelf ? profile.name || 'You' : remoteProfile?.name || 'Member',
  };
  const canMessageUser = useAppStore((s) => s.canMessageUser);
  const followState = useAppStore(s => s.getFollowState(user.id));
  const [changing, setChanging] = useState(false);
  const [unblockFailed, setUnblockFailed] = useState(false);
  const muteUser = useAppStore((s) => s.muteUser);

  const canMessage = canMessageUser(user.id);
  const [menuVisible, setMenuVisible] = useState(false);
  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string }>({
    visible: false,
    title: '',
    message: '',
  });

  if (routeUid && !isSelf && (blocked || (!loadingRemote && !remoteProfile))) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Header back onBack={() => navigation.goBack()} title="Profile" />
        <View style={{ alignItems: 'center', padding: sp.lg, gap: sp.md }}>
          <Sans size={14} color={t.textSub}>{blocked ? 'Profile unavailable.' : loadingRemote ? 'Loading profile...' : loadFailed ? 'Could not load this profile.' : 'Profile unavailable.'}</Sans>
           {blocked && <NeoBtn small disabled={changing} onPress={async () => {
            setChanging(true);
            setUnblockFailed(false);
            const saved = await applySocialAction(viewerUid, routeUid, 'unblock');
            setChanging(false);
            setUnblockFailed(!saved);
          }}>Unblock</NeoBtn>}
          {blocked && unblockFailed && <Sans color={t.danger}>Could not unblock this member. Try again.</Sans>}
          {!blocked && loadFailed && !loadingRemote ? <NeoBtn small onPress={() => setAttempt((value) => value + 1)}>Retry</NeoBtn> : null}
        </View>
      </View>
    );
  }

  const identity = <ProfileIdentity name={user.name} username={isSelf ? profile.username : remoteProfile?.username}
          city={isSelf ? profile.city : remoteProfile?.city} bio={isSelf ? profile.bio : remoteProfile?.bio}
          avatarUrl={isSelf ? profile.avatarUrl : remoteProfile?.avatarUrl}
          activities={isSelf ? profile.activities : remoteProfile?.activities}>
          {!isSelf && <View style={{flexDirection:'row',gap:sp.sm}}>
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
          <NeoBtn invert small disabled={isSelf || blocked || !routeUid || !canMessage} onPress={() => routeUid && navigateToChatThread(navigation, routeUid)} style={{ flex: 1 }}>
            {blocked ? 'Blocked' : canMessage ? 'Message' : 'Chat unavailable'}
          </NeoBtn>
        </View>}</ProfileIdentity>;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        back
        onBack={() => navigation.goBack()}
        title="Profile"
        right={!isSelf &&
          <Pressable accessibilityRole="button" accessibilityLabel="Profile actions" onPress={() => setMenuVisible(true)} style={{ padding: sp.sm }}>
            <Text style={{ fontSize: 16, color: t.text }}>â‹¯</Text>
          </Pressable>
        }
      />

      {loadingRemote && !isSelf && <Sans color={t.textMute} style={{padding:sp.lg}}>Loading profile…</Sans>}
      <View style={{flex:1,opacity:loadingRemote && !isSelf ? 0 : 1}}
        pointerEvents={loadingRemote && !isSelf ? 'none' : 'auto'}
        importantForAccessibility={loadingRemote && !isSelf ? 'no-hide-descendants' : 'auto'}>
      {remoteProfile && !isSelf && !remoteProfile.summary ? <ScrollView>{identity}</ScrollView> :
      <ProfileContent viewer={viewerUid} owner={isSelf ? viewerUid : routeUid}
        onPost={id => navigation.push('SharedItem', {kind:'post',id})}
        onOuting={id => navigation.push('SharedItem', {kind:'outing',id})}
        onPerson={id => navigation.push('UserDetails', {userUid:id})}
        visitorSummary={isSelf ? undefined : remoteProfile?.summary ?? null}
        onSummaryRefresh={isSelf ? undefined : () => setAttempt(value => value+1)}
        header={identity} />}
      </View>

      <Modal visible={menuVisible} transparent animationType="none" onRequestClose={() => setMenuVisible(false)}>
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
              disabled={!routeUid}
              onPress={() => {
                setMenuVisible(false);
                navigation.navigate('Report', { kind: 'member', target: routeUid, label: user.name });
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

