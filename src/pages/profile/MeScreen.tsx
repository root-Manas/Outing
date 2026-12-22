import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Header } from '../../components/Header.tsx';
import { Sans } from '../../components/Wordmark.tsx';
import { ProfileContent } from '../../components/profile/ProfileContent.tsx';
import { ProfileIdentity } from '../../components/profile/ProfileIdentity.tsx';
import { ProfileRankSection, profileLevel } from '../../components/profile/ProfileRankSection.tsx';
import { useSavedPostList } from '../../features/feed/savedPosts.ts';
import { myProfileStats, type ProfileItem } from '../../features/profile/profileContent.ts';
import { shareContent } from '../../features/people/shareContent.ts';
import { normalizeMediaUrl, useAppStore } from '../../store/appStore.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';

export function MeScreen() {
  const { t } = useTheme();
  const focused = useIsFocused();
  const navigation = useNavigation<any>();
  const owner = useAppStore(s => s.session?.user?.id);
  const profile = useAppStore(s => s.profile);
  const currentUserId = useAppStore(s => s.currentUserId);
  const outings = useAppStore(s => s.outings);
  const outingParticipants = useAppStore(s => s.outingParticipants);
  const posts = useAppStore(s => s.posts);
  const savedPosts = useAppStore(s => s.savedPosts);
  const [attendedCount, setAttendedCount] = useState(0);

  const savedList = useSavedPostList(owner, savedPosts, posts, 50);

  const localStats = useMemo(() => {
    const hosted = outings.filter(o => (o.hostUserId ? o.hostUserId === owner : o.createdBy === currentUserId));
    const attended = outings.filter(o => {
      const isHost = o.hostUserId ? o.hostUserId === owner : o.createdBy === currentUserId;
      if (isHost) return false;
      const st = outingParticipants[o.id]?.[currentUserId];
      return st === 'confirmed' || st === 'attended';
    });
    const myPosts = posts.filter(p => (p.authorUserId ? p.authorUserId === owner : p.user === 'You'));
    const points = hosted.length * 50 + attended.length * 30 + myPosts.length * 15;
    const skill =
      points >= 1200 ? 'legend'
      : points >= 700 ? 'elite'
      : points >= 350 ? 'advanced'
      : points >= 150 ? 'intermediate'
      : points >= 50 ? 'explorer'
      : 'newcomer';
    const recent = [
      ...hosted.map(o => ({ event: `Hosted ${o.title}`, pts: 50, date: o.date || '' })),
      ...attended.map(o => ({ event: `Joined ${o.title}`, pts: 30, date: o.date || '' })),
      ...myPosts.map(p => ({ event: 'Published a post', pts: 15, date: p.time || '' })),
    ].slice(0, 10);
    const attendedItems: ProfileItem[] = attended.map(o => ({
      kind: 'outing',
      id: o.id,
      stamp: o.startTime || o.date || new Date().toISOString(),
      title: o.title,
      place: o.location || '',
      going: o.attendees || Object.keys(outingParticipants[o.id] || {}).length,
      max: o.max || null,
      status: 'upcoming',
    }));
    return {
      points,
      skill,
      sessions: hosted.length + attended.length,
      attendedCount: attended.length,
      recent,
      attendedItems,
    };
  }, [currentUserId, outingParticipants, outings, owner, posts]);

  const loadStats = useCallback(async () => {
    if (!owner) return;
    try {
      const stats = await myProfileStats();
      if (useAppStore.getState().session?.user?.id !== owner) return;
      const points = Math.max(stats?.points ?? 0, localStats.points);
      const sessions = Math.max(stats?.sessions ?? 0, localStats.sessions);
      const nextAttended = Math.max(stats?.attended_count ?? 0, localStats.attendedCount);
      const skill =
        points >= 1200 ? 'legend'
        : points >= 700 ? 'elite'
        : points >= 350 ? 'advanced'
        : points >= 150 ? 'intermediate'
        : points >= 50 ? 'explorer'
        : (stats?.skill_level || localStats.skill);
      setAttendedCount(nextAttended);
      useAppStore.setState(state => ({
        profile: {
          ...state.profile,
          points: Math.max(state.profile.points, points),
          skill,
          sessions: Math.max(state.profile.sessions, sessions),
          streak: stats?.streak ?? (sessions > 0 ? Math.max(state.profile.streak, 1) : state.profile.streak),
          rank: stats?.city_rank ?? state.profile.rank,
          recent: stats?.recent?.length ? stats.recent : localStats.recent,
        },
      }));
    } catch {}
  }, [localStats, owner]);

  useEffect(() => {
    if (focused) void loadStats();
  }, [focused, loadStats]);

  const savedItems = useMemo<ProfileItem[]>(() => {
    return savedList.items.map(post => ({
      kind: 'post',
      id: post.id,
      stamp: post.time || new Date().toISOString(),
      text: post.text || '',
      media: normalizeMediaUrl(post.mediaUrl),
      video: post.mediaKind === 'video',
      likes: post.likes || 0,
      comments: post.comments || 0,
    }));
  }, [savedList.items]);

  if (!owner) return null;

  const level = profileLevel(profile.points);

  const actions = (
    <View style={styles.actions}>
      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate('EditProfile')}
        style={[styles.action, { backgroundColor: t.invBg, borderColor: t.borderHi }]}
      >
        <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
          <Path
            d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
            fill="none"
            stroke={t.inv}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <Sans size={13} weight="700" color={t.inv}>
          Edit Profile
        </Sans>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => void shareContent('profile', owner, profile.name + ' on Outing')}
        style={[styles.action, { backgroundColor: t.surface, borderColor: t.borderHi }]}
      >
        <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
          <Path
            d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"
            fill="none"
            stroke={t.text}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <Sans size={13} weight="700" color={t.text}>
          Share
        </Sans>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate('FeedTab', { openComposer: true })}
        style={[styles.action, { backgroundColor: t.surface, borderColor: t.borderHi }]}
      >
        <Svg width={15} height={15} viewBox="0 0 24 24" accessible={false}>
          <Path d="M12 5v14M5 12h14" fill="none" stroke={t.text} strokeWidth={2.1} strokeLinecap="round" />
        </Svg>
        <Sans size={13} weight="700" color={t.text}>
          New Post
        </Sans>
      </Pressable>
    </View>
  );

  return (
    <View style={[styles.page, { backgroundColor: t.bg }]}>
      <Header
        wordmark
        showNotification={false}
        right={
          <View style={styles.tools}>
            <Pressable
              accessibilityLabel="Account settings"
              accessibilityRole="button"
              style={[styles.toolBtn, { backgroundColor: t.surface, borderColor: t.borderHi }]}
              onPress={() => navigation.navigate('AccountSettings')}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
                <Circle cx={12} cy={12} r={3} fill="none" stroke={t.text} strokeWidth={1.8} />
                <Path
                  d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                  fill="none"
                  stroke={t.text}
                  strokeWidth={1.7}
                  strokeLinejoin="round"
                />
              </Svg>
            </Pressable>
          </View>
        }
      />
      <ProfileContent
        key={owner}
        owner={owner}
        viewer={owner}
        header={null}
        showExtendedTabs
        attendedCount={Math.max(attendedCount, localStats.attendedCount)}
        attendedFallback={localStats.attendedItems}
        savedItems={savedItems}
        onSummaryRefresh={() => void loadStats()}
        renderHeader={({ summary, openConnections }) => (
          <View>
            <ProfileIdentity
              {...profile}
              levelBadge={`LVL ${level}`}
              statsRow={
                <View style={styles.statsRow}>
                  <Pressable accessibilityRole="button" onPress={() => openConnections('Followers')} style={styles.statBtn}>
                    <Sans size={13} color={t.textMute}>
                      <Sans size={13} weight="700" color={t.text}>
                        {summary?.followers_count ?? 0}
                      </Sans>{' '}
                      followers
                    </Sans>
                  </Pressable>
                  <View style={[styles.statDivider, { backgroundColor: t.border }]} />
                  <Pressable accessibilityRole="button" onPress={() => openConnections('Following')} style={styles.statBtn}>
                    <Sans size={13} color={t.textMute}>
                      <Sans size={13} weight="700" color={t.text}>
                        {summary?.following_count ?? 0}
                      </Sans>{' '}
                      following
                    </Sans>
                  </Pressable>
                </View>
              }
            />
            <ProfileRankSection
              points={profile.points}
              skill={profile.skill}
              streak={profile.streak}
              sessions={profile.sessions}
              rank={profile.rank}
              city={profile.city}
              hostedCount={summary?.hosted_count ?? 0}
              attendedCount={attendedCount}
              postsCount={summary?.posts_count ?? 0}
              followersCount={summary?.followers_count ?? 0}
              recent={profile.recent}
            />
            {actions}
          </View>
        )}
        onPost={id => navigation.navigate('SharedItem', { kind: 'post', id })}
        onOuting={id => useAppStore.getState().outings.some(o => o.id === id)
          ? navigation.navigate('OutingDetails', { outingId: id })
          : navigation.navigate('SharedItem', { kind: 'outing', id })}
        onPerson={id => navigation.navigate('UserDetails', { userUid: id })}
        onMyOutings={() => navigation.navigate('MyOutings')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  actions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  action: {
    flex: 1,
    minHeight: 42,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toolBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  statBtn: { minHeight: 28, justifyContent: 'center' },
  statDivider: { width: 1, height: 12 },
});
