import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Header } from '../../components/Header.tsx';
import { LoadingPlaceholder } from '../../components/LoadingPlaceholder.tsx';
import { Sans, Syne } from '../../components/Wordmark.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { ProfileContent } from '../../components/profile/ProfileContent.tsx';
import { ProfileIdentity } from '../../components/profile/ProfileIdentity.tsx';
import { profileLevel } from '../../components/profile/ProfileRankSection.tsx';
import { skillInfo } from '../../lib/catalog.ts';
import { sp } from '../../theme/tokens.ts';

import { CustomPrompt } from '../../components/CustomPrompt.tsx';
import { normalizeMediaUrl, stableUserIdFromUuid, useAppStore } from '../../store/appStore.ts';
import { isUuid, navigateToChatThread } from '../../app/routeHelpers.ts';
import { applySocialAction } from '../../features/people/socialService.ts';
import { profileSummary, userProfileStats, type ProfileSummary, type UserProfileStats } from '../../features/profile/profileContent.ts';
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
  stats: UserProfileStats | null;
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
          let stats: UserProfileStats | null = null;
          let row;
          try {
            [summary, stats] = await Promise.all([
              profileSummary(uid),
              userProfileStats(uid).catch(() => null),
            ]);
            row = summary;
          } catch (error) {
            if ((error as {code?:string})?.code !== 'PGRST202') throw error;
            const legacy = await supabase.rpc('get_user_profile_public_v1', {p_user_id:uid});
            if (legacy.error) throw legacy.error;
            row = Array.isArray(legacy.data) ? legacy.data[0] : null;
          }
          if (!row) return null;
          return {
            id: uid, summary, stats,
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
        <Header back onBack={() => navigation.goBack()} title="Profile" showNotification={false} />
        <View style={{ margin: sp.lg, padding: sp.lg, borderRadius: 16, borderWidth: 2, borderBottomWidth: 5, borderColor: t.borderHi, backgroundColor: t.surface, alignItems: 'center', gap: sp.md }}>
          <Syne size={18} style={{ color: t.text }}>
            {blocked ? 'Profile blocked' : loadFailed ? 'Could not load profile' : 'Profile unavailable'}
          </Syne>
          <Sans size={14} color={t.textSub}>
            {blocked ? 'Unblock this member to view their profile.' : loadFailed ? 'Check your connection and try again.' : 'This profile is private or unavailable.'}
          </Sans>
          {blocked && <NeoBtn small disabled={changing} onPress={async () => {
            setChanging(true);
            setUnblockFailed(false);
            const saved = await applySocialAction(viewerUid, routeUid, 'unblock');
            setChanging(false);
            setUnblockFailed(!saved);
          }}>Unblock</NeoBtn>}
          {blocked && unblockFailed && <Sans color={t.danger}>Could not unblock this member. Try again.</Sans>}
          {!blocked && loadFailed && !loadingRemote ? <NeoBtn small invert onPress={() => setAttempt((value) => value + 1)}>Retry</NeoBtn> : null}
        </View>
      </View>
    );
  }

  const renderIdentity = (
    summary?: ProfileSummary | null,
    openConnections?: (kind: 'Followers' | 'Following') => void,
  ) => {
    const joinedYear = summary && Number.isFinite(Date.parse(summary.joined_at))
      ? new Date(summary.joined_at).getFullYear()
      : null;
    const fallbackPoints = summary ? summary.hosted_count * 50 + summary.posts_count * 15 : 0;
    const visitorPoints = isSelf
      ? profile.points
      : Math.max(remoteProfile?.stats?.points ?? 0, fallbackPoints);
    const visitorLevel = profileLevel(visitorPoints);
    const visitorSkill = isSelf
      ? profile.skill
      : remoteProfile?.stats?.skill_level ||
        (visitorPoints >= 1200 ? 'legend'
          : visitorPoints >= 700 ? 'elite'
          : visitorPoints >= 350 ? 'advanced'
          : visitorPoints >= 150 ? 'intermediate'
          : visitorPoints >= 50 ? 'explorer'
          : 'newcomer');
    const tier = skillInfo(visitorSkill);
    const progressPct = Math.min(100, Math.max(0, Math.round(((visitorPoints - (visitorLevel - 1) * 100) / 100) * 100)));
    const visitorSessions = isSelf
      ? profile.sessions
      : Math.max(remoteProfile?.stats?.sessions ?? 0, summary?.hosted_count ?? 0);
    return (
      <View>
        <ProfileIdentity
          name={user.name}
          username={isSelf ? profile.username : remoteProfile?.username}
          city={isSelf ? profile.city : remoteProfile?.city}
          bio={isSelf ? profile.bio : remoteProfile?.bio}
          avatarUrl={isSelf ? profile.avatarUrl : remoteProfile?.avatarUrl}
          activities={isSelf ? profile.activities : remoteProfile?.activities}
          levelBadge={`LVL ${visitorLevel}`}
          statsRow={summary ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
              <Pressable
                accessibilityRole="button"
                disabled={!openConnections}
                onPress={() => openConnections?.('Followers')}
                style={{ minHeight: 28, justifyContent: 'center' }}
              >
                <Sans size={13} color={t.textMute}>
                  <Sans size={13} weight="700" color={t.text}>{summary.followers_count}</Sans> followers
                </Sans>
              </Pressable>
              <View style={{ width: 1, height: 12, backgroundColor: t.borderHi }} />
              <Pressable
                accessibilityRole="button"
                disabled={!openConnections}
                onPress={() => openConnections?.('Following')}
                style={{ minHeight: 28, justifyContent: 'center' }}
              >
                <Sans size={13} color={t.textMute}>
                  <Sans size={13} weight="700" color={t.text}>{summary.following_count}</Sans> following
                </Sans>
              </Pressable>
            </View>
          ) : undefined}
        >
          {summary ? (
            <View style={{ borderRadius: 16, borderWidth: 2, borderBottomWidth: 5, borderColor: t.borderHi, backgroundColor: t.surface, overflow: 'hidden' }}>
              <View style={{ padding: 14, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View>
                    <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 1 }}>RANK & XP</Sans>
                    <Syne size={16} style={{ color: t.text }}>Level {visitorLevel} · {tier.label}</Syne>
                  </View>
                  <Sans size={12} weight="700" color={t.text}>{visitorPoints.toLocaleString()} XP</Sans>
                </View>
                <View style={{ height: 7, borderRadius: 4, borderWidth: 1.5, borderColor: t.borderHi, backgroundColor: t.surfaceHigh, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.max(progressPct, visitorPoints > 0 ? 4 : 0)}%`, height: '100%', backgroundColor: t.invBg }} />
                </View>
              </View>
              <View style={{ flexDirection: 'row', borderTopWidth: 2, borderTopColor: t.borderHi, paddingVertical: 10 }}>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Syne size={15} style={{ color: t.text }}>{visitorSessions}</Syne>
                  <Sans size={10} color={t.textMute}>Sessions</Sans>
                </View>
                <View style={{ flex: 1, alignItems: 'center', borderLeftWidth: 2, borderRightWidth: 2, borderColor: t.borderHi }}>
                  <Syne size={15} style={{ color: t.text }}>{summary.posts_count}</Syne>
                  <Sans size={10} color={t.textMute}>Posts</Sans>
                </View>
                <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 2, borderColor: t.borderHi }}>
                  <Syne size={15} style={{ color: t.text }}>{summary.hosted_count}</Syne>
                  <Sans size={10} color={t.textMute}>Hosted</Sans>
                </View>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Syne size={15} style={{ color: t.text }}>{joinedYear ?? '—'}</Syne>
                  <Sans size={10} color={t.textMute}>Joined</Sans>
                </View>
              </View>
            </View>
          ) : null}

          {!isSelf && (
            <View style={{ flexDirection: 'row', gap: sp.sm }}>
              <NeoBtn
                full
                small
                invert={followState === 'follow'}
                disabled={changing || isSelf || !routeUid || blocked}
                onPress={async () => {
                  setChanging(true);
                  const action = followState === 'following' || followState === 'requested' ? 'unfollow' : 'follow';
                  const saved = await applySocialAction(viewerUid, routeUid, action);
                  setChanging(false);
                  if (!saved) setPrompt({ visible: true, title: 'Update failed', message: 'Your follow status could not be changed.' });
                }}
                style={{ flex: 1 }}
              >
                {followState === 'following' ? 'Following' : followState === 'requested' ? 'Requested' : 'Follow'}
              </NeoBtn>
              <NeoBtn
                invert={followState !== 'follow'}
                small
                disabled={isSelf || blocked || !routeUid || !canMessage}
                onPress={() => routeUid && navigateToChatThread(navigation, routeUid)}
                style={{ flex: 1 }}
              >
                {blocked ? 'Blocked' : canMessage ? 'Message' : 'Chat unavailable'}
              </NeoBtn>
            </View>
          )}
        </ProfileIdentity>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        back
        onBack={() => navigation.goBack()}
        title={remoteProfile?.username ? `@${remoteProfile.username}` : 'Profile'}
        showNotification={false}
        right={!isSelf && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Profile actions"
            onPress={() => setMenuVisible(true)}
            style={{ width: 38, height: 38, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontSize: 16, fontWeight: '700', color: t.text }}>⋯</Text>
          </Pressable>
        )}
      />

      {loadingRemote && !isSelf ? (
        <LoadingPlaceholder variant="profile" label="Loading profile" />
      ) : (
        <View style={{ flex: 1 }}>
          {remoteProfile && !isSelf && !remoteProfile.summary ? (
            <ScrollView>{renderIdentity(null)}</ScrollView>
          ) : (
            <ProfileContent
              viewer={viewerUid}
              owner={isSelf ? viewerUid : routeUid}
              onPost={id => navigation.push('SharedItem', { kind: 'post', id })}
              onOuting={id => navigation.push('SharedItem', { kind: 'outing', id })}
              onPerson={id => navigation.push('UserDetails', { userUid: id })}
              visitorSummary={isSelf ? undefined : remoteProfile?.summary ?? null}
              onSummaryRefresh={isSelf ? undefined : () => setAttempt(value => value + 1)}
              header={null}
              renderHeader={({ summary, openConnections }) => renderIdentity(summary, openConnections)}
            />
          )}
        </View>
      )}

      <Modal visible={menuVisible} transparent animationType="none" onRequestClose={() => setMenuVisible(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setMenuVisible(false)} />
          <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 2, borderLeftWidth: 2, borderRightWidth: 2, borderColor: t.borderHi, padding: sp.lg, gap: 10 }}>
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
              style={{ borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 10, paddingVertical: 13, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={14} weight="700" color={t.text}>Mute</Sans>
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
              style={{ borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 10, paddingVertical: 13, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={14} weight="700" color={t.text}>{blocked ? 'Unblock' : 'Block'}</Sans>
            </Pressable>
            <Pressable
              disabled={!routeUid}
              onPress={() => {
                setMenuVisible(false);
                navigation.navigate('Report', { kind: 'member', target: routeUid, label: user.name });
              }}
              style={{ borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.danger, borderRadius: 10, paddingVertical: 13, backgroundColor: t.surface, alignItems: 'center' }}
            >
              <Sans size={14} weight="700" color={t.danger}>Report</Sans>
            </Pressable>
            <Pressable onPress={() => setMenuVisible(false)} style={{ borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 10, paddingVertical: 13, backgroundColor: t.surfaceHigh, alignItems: 'center' }}>
              <Sans size={14} weight="700" color={t.text}>Cancel</Sans>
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
