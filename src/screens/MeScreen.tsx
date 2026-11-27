import { useSavedPostList } from '../services/savedPosts';
import { readRecommendationPreferences, setRecommendationPreferences } from '../services/recommendationPreferences';
import { PlaceLink } from '../components/PlaceLink';
import { shareContent } from '../services/shareContent';
import { useActivityCatalog } from '../services/activityService';
import React, { useCallback, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Text, Image, RefreshControl, Modal, Linking } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { skillInfo } from '../data/catalog';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { SkillTag } from '../components/Tags';
import { pushEnabled, setPushEnabled } from '../services/pushRegistration';
import { supabase } from '../services/supabaseClient';
import { applySocialAction, refreshRelationships } from '../services/socialService';
import { stableUserIdFromUuid, useAppStore } from '../store/appStore';
import { CustomPrompt } from '../components/CustomPrompt';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

/* ─── Section Title ───────────────────────────────────────────────────────── */
function SectionTitle({ label, right, t }: { label: string; right?: React.ReactNode; t: any }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
      <Sans size={10} weight="700" color={t.textDim} style={{ textTransform: 'uppercase', letterSpacing: 1.5 }}>{label}</Sans>
      {right}
    </View>
  );
}

/* ─── Settings Row ────────────────────────────────────────────────────────── */
function SettingsRow({ icon, label, onPress, right, danger, t }: { icon: string; label: string; onPress: () => void; right?: React.ReactNode; danger?: boolean; t: any }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: t.border }}>
      <Text style={{ fontSize: 16, marginRight: 12 }}>{icon}</Text>
      <Sans size={14} weight="500" color={danger ? t.danger : t.text} style={{ flex: 1 }}>{label}</Sans>
      {right || (!danger ? <View style={{ width: 8, height: 8, borderRightWidth: 2, borderBottomWidth: 2, borderColor: t.textDim, transform: [{ rotate: '-45deg' }] }} /> : null)}
    </Pressable>
  );
}

export function MeScreen() {
  const { t, theme, toggle } = useTheme();
  const nav = useNavigation<any>();
  const profile = useAppStore((s) => s.getProfile());
  const sessionUserId = useAppStore((s) => s.session?.user?.id);
  const scroll = React.useRef<ScrollView>(null);
  const settingsY = React.useRef(0);
  const follows = useAppStore((s) => s.follows);
  const posts = useAppStore((s) => s.posts);
  const savedPosts = useAppStore((s) => s.savedPosts);
  const outings = useAppStore((s) => s.outings);
  const outingParticipants = useAppStore((s) => s.outingParticipants);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const signOut = useAppStore((s) => s.signOut);
  const incomingFollows = useAppStore((s) => s.incomingFollows);
  const syncBackendData = useAppStore((s) => s.syncBackendData);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(useCallback(() => {
    if (sessionUserId) void refreshRelationships(sessionUserId).catch(() => {});
  }, [sessionUserId]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([syncBackendData({ force: true }), sessionUserId && refreshRelationships(sessionUserId).catch(() => {})]);
    } finally {
      setRefreshing(false);
    }
  }, [syncBackendData, sessionUserId]);

  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string }>({ visible: false, title: '', message: '' });

  // Gamification
  const cur = useMemo(() => skillInfo(profile.skill), [profile.skill]);
  const nextLevel = 700;
  const progressPct = Math.min(100, Math.round(((profile.points - cur.min) / (nextLevel - cur.min)) * 100));

  // Counts
  const [privacy, setPrivacy] = useState<{ hidden: boolean } | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [recommendationChoice, setRecommendationChoice] = useState<boolean | null>(null);
  const [recommendationBusy, setRecommendationBusy] = useState(false);
  const openRecommendations = async () => {
    if (!sessionUserId || recommendationBusy) return;
    setRecommendationBusy(true);
    try {
      const value = await readRecommendationPreferences(sessionUserId);
      if (useAppStore.getState().session?.user?.id === sessionUserId) setRecommendationChoice(value.enabled);
    } catch {
      setPrompt({ visible: true, title: 'Recommendations', message: 'Could not load your preference. Try again.' });
    } finally { setRecommendationBusy(false); }
  };
  const saveRecommendations = async () => {
    if (!sessionUserId || recommendationChoice === null || recommendationBusy) return;
    setRecommendationBusy(true);
    try {
      await setRecommendationPreferences(sessionUserId, !recommendationChoice);
      setRecommendationChoice(null);
    } catch {
      setRecommendationChoice(null);
      setPrompt({ visible: true, title: 'Recommendations', message: 'Could not save your preference. Try again.' });
    } finally { setRecommendationBusy(false); }
  };
  const showPrivacy = async () => {
    if (!sessionUserId || privacyBusy) return;
    setPrivacyBusy(true);
    try {
      const { data, error } = await supabase.from('user_settings').select('profile_private')
        .eq('user_id', sessionUserId).maybeSingle();
      if (error) throw error;
      if (sessionUserId === useAppStore.getState().session?.user?.id) setPrivacy({ hidden: !!data?.profile_private });
    } catch {
      setPrompt({ visible: true, title: 'Privacy', message: 'Could not load your privacy setting. Please retry.' });
    } finally { setPrivacyBusy(false); }
  };
  const changePrivacy = async () => {
    if (!privacy || !sessionUserId || privacyBusy) return;
    setPrivacyBusy(true);
    try {
      const { error } = await supabase.from('user_settings').upsert({ user_id: sessionUserId, profile_private: !privacy.hidden });
      if (error) throw error;
      setPrivacy({ hidden: !privacy.hidden });
    } catch {
      setPrivacy(null);
      setPrompt({ visible: true, title: 'Privacy', message: 'Your privacy setting could not be changed.' });
    } finally { setPrivacyBusy(false); }
  };
  const blocked = useAppStore(s => s.blockedUsers);
  const [blockedList, setBlockedList] = useState<{ targets: string[] } | null>(null);
  const [pushPreference, setPushPreference] = useState<boolean | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const openPushSettings = async () => {
    if (!sessionUserId || pushBusy) return;
    setPushBusy(true);
    try { const enabled = await pushEnabled(sessionUserId); if (sessionUserId === useAppStore.getState().session?.user?.id) setPushPreference(enabled); }
    catch { setPrompt({ visible: true, title: 'Device notifications', message: 'Could not read your device settings.' }); }
    finally { setPushBusy(false); }
  };
  const changePush = async () => {
    if (!sessionUserId || pushPreference === null || pushBusy) return;
    setPushBusy(true);
    try {
      await setPushEnabled(sessionUserId, !pushPreference);
      setPushPreference(!pushPreference);
    } catch (error) {
      setPushPreference(null);
      setPrompt({ visible: true, title: 'Device notifications', message: error instanceof Error ? error.message : 'Registration failed. Please try again.' });
    } finally { setPushBusy(false); }
  };
  const showBlocked = async () => {
    if (!sessionUserId) return;
    try {
      const targets = await refreshRelationships(sessionUserId);
      if (!targets) throw new Error();
      setBlockedList({ targets });
    } catch {
      setPrompt({ visible: true, title: 'Blocked members', message: 'Could not load blocked members. Please try again.' });
    }
  };
  const followingCount = follows.length;
  const followerCount = incomingFollows.length;
  const myPosts = useMemo(
    () => posts.filter((p) => (
      (sessionUserId && p.authorUserId === sessionUserId)
      || p.user === 'You'
    )),
    [posts, sessionUserId],
  );

  // My outings = created + participating
  const myOutings = useMemo(() => outings.filter((o) => {
    if (o.createdBy === currentUserId) return true;
    const participants = outingParticipants[o.id] || {};
    return currentUserId in participants;
  }), [outings, outingParticipants, currentUserId]);

  const mySavedPosts = useSavedPostList(sessionUserId, savedPosts, posts, 2);

  // Activities
  const activityCatalog = useActivityCatalog([...profile.activities, ...outings.map(outing => outing.activity)]);
  const profileActivities = useMemo(() => {
    return profile.activities.slice(0, 6).map((id) => {
      const act = activityCatalog.find((a) => a.id === id);
      return act ? { emoji: act.emoji, label: act.label } : { emoji: '✨', label: id };
    });
  }, [profile.activities, activityCatalog]);

  // Navigation helpers (MeScreen is inside tab, stack screens need parent navigator)
  const go = (screen: string, params?: any) => {
    nav.getParent()?.navigate(screen, params);
  };

  const shareProfile = () => void shareContent('profile', sessionUserId, `${profile.name} on Outing`);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title="Profile" showNotification={false} right={
        <Pressable accessibilityRole="button" onPress={() => scroll.current?.scrollTo({ y: settingsY.current, animated: true })} style={{ padding: 8 }}>
          <Sans size={13} weight="700" color={t.text}>Settings</Sans>
        </Pressable>
      } />

      <ScrollView ref={scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.text} />}
        contentContainerStyle={{ paddingBottom: 100, paddingHorizontal: 16 }}
      >

        {/* ── Identity Card ──────────────────────────────── */}
        <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, overflow: 'hidden', marginTop: 12 }}>
          <View style={{ padding: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
              {/* Avatar */}
              <View style={{ width: 72, height: 72, backgroundColor: t.bg, borderWidth: 3, borderColor: t.text, alignItems: 'center', justifyContent: 'center' }}>
                {profile.avatarUrl ? (
                  <Image source={{ uri: profile.avatarUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                ) : (
                  <Syne size={24} style={{ color: t.text }}>{profile.initials}</Syne>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Syne size={20} style={{ color: t.text, marginBottom: 2 }}>{profile.name}</Syne>
                <Sans size={12} color={t.textDim}>{profile.city} · Since {profile.memberSince}</Sans>

                {/* Skill badge */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  <SkillTag level={profile.skill} />
                </View>
              </View>
            </View>

            {/* Bio */}
            {profile.bio ? (
              <Sans size={13} color={t.textSub} style={{ marginTop: 12, lineHeight: 19 }}>{profile.bio}</Sans>
            ) : null}
          </View>

          {/* Followers / Following / Outings */}
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.border }}>
            <Pressable style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRightWidth: 1, borderRightColor: t.border }}>
              <Syne size={17} style={{ color: t.text }}>{followerCount}</Syne>
              <Sans size={10} color={t.textDim}>Followers</Sans>
            </Pressable>
            <Pressable style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRightWidth: 1, borderRightColor: t.border }}>
              <Syne size={17} style={{ color: t.text }}>{followingCount}</Syne>
              <Sans size={10} color={t.textDim}>Following</Sans>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="My outings" onPress={() => go('MyOutings')} style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
              <Syne size={17} style={{ color: t.text }}>{myOutings.length}</Syne>
              <Sans size={12} weight="700" color={t.textSub}>My outings</Sans>
            </Pressable>
          </View>

          {/* CTA row */}
          <View style={{ flexDirection: 'row', padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: t.border }}>
            <Pressable onPress={() => go('EditProfile')} style={{ flex: 1, backgroundColor: t.text, paddingVertical: 10, alignItems: 'center' }}>
              <Sans size={13} weight="700" color={t.bg}>Edit Profile</Sans>
            </Pressable>
            <Pressable onPress={shareProfile} style={{ flex: 1, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, paddingVertical: 10, alignItems: 'center' }}>
              <Sans size={13} weight="700" color={t.text}>Share</Sans>
            </Pressable>
          </View>
        </View>

        {/* ── What I'm Into ──────────────────────────────── */}
        {profileActivities.length > 0 ? (
          <View style={{ marginTop: 20 }}>
            <SectionTitle label="What I'm Into" right={
              <Pressable onPress={() => go('EditProfile')}>
                <Sans size={11} weight="700" color={t.textDim}>Edit ›</Sans>
              </Pressable>
            } t={t} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {profileActivities.map((a) => (
                <View key={a.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Text style={{ fontSize: 16 }}>{a.emoji}</Text>
                  <Sans size={12} weight="500" color={t.text}>{a.label}</Sans>
                </View>
              ))}
              {profile.activities.length > 6 ? (
                <Pressable onPress={() => go('EditProfile')} style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, paddingHorizontal: 14, paddingVertical: 8, justifyContent: 'center' }}>
                  <Sans size={12} weight="600" color={t.textDim}>+{profile.activities.length - 6} more</Sans>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* ── Gamification Card ───────────────────────────── */}
        <View style={{ marginTop: 20, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
          {/* XP Header */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderBottomColor: t.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <SkillTag level={profile.skill} />
              <Sans size={12} weight="600" color={t.text}>{profile.points} XP</Sans>
            </View>
            <Sans size={11} color={t.textDim}>{nextLevel - profile.points} XP to {cur.label === 'Explorer' ? 'Connector' : 'next'}</Sans>
          </View>
          {/* Progress bar */}
          <View style={{ paddingHorizontal: 14, paddingVertical: 10 }}>
            <View style={{ height: 6, backgroundColor: t.bg, overflow: 'hidden' }}>
              <View style={{ width: `${progressPct}%`, height: '100%', backgroundColor: t.text }} />
            </View>
          </View>
          {/* Stats row */}
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.border }}>
            <View style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRightWidth: 1, borderRightColor: t.border }}>
              <Syne size={18} style={{ color: t.text }}>{profile.sessions}</Syne>
              <Sans size={9} color={t.textDim}>Sessions</Sans>
            </View>
            <View style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRightWidth: 1, borderRightColor: t.border }}>
              <Syne size={18} style={{ color: t.text }}>{profile.streak}🔥</Syne>
              <Sans size={9} color={t.textDim}>Streak</Sans>
            </View>
            <View style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
              <Syne size={18} style={{ color: t.text }}>#{profile.rank}</Syne>
              <Sans size={9} color={t.textDim}>{profile.city}</Sans>
            </View>
          </View>
        </View>

        {/* ── My Outings ─────────────────────────────────── */}
        <View style={{ marginTop: 20 }}>
          <SectionTitle label="My Outings" right={
            <Pressable accessibilityRole="button" accessibilityLabel="See all my outings" onPress={() => go('MyOutings')} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 }}>
              <Sans size={12} weight="700" color={t.textSub}>See all</Sans>
            </Pressable>
          } t={t} />

          {myOutings.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {myOutings.slice(0, 6).map((outing) => {
                const act = activityCatalog.find((a) => a.id === outing.activity);
                const pCount = Object.keys(outingParticipants[outing.id] || {}).length;
                return (
                  <Pressable
                    key={outing.id}
                    onPress={() => go('OutingDetails', { outingId: outing.id })}
                    style={{ width: 200, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}
                  >
                    <View style={{ height: 4, backgroundColor: t.text }} />
                    <View style={{ padding: 12 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                        {act ? <Text style={{ fontSize: 18 }}>{act.emoji}</Text> : null}
                        <Syne size={13} style={{ color: t.text, flex: 1 }} numberOfLines={1}>{outing.title}</Syne>
                      </View>
                      <Sans size={11} color={t.textDim} numberOfLines={1}>📅 {outing.date}</Sans>
                      <PlaceLink value={outing.location} size={11} color={t.textSub} />
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                        <Sans size={10} weight="600" color={t.textDim}>👥 {pCount}/{outing.max || '∞'}</Sans>
                        <View style={{ backgroundColor: t.bg, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: t.border }}>
                          <Sans size={9} weight="700" color={t.text}>
                            {outing.createdBy === currentUserId ? 'HOSTED' : 'JOINED'}
                          </Sans>
                        </View>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <Pressable
              onPress={() => go('CreateOuting')}
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderStyle: 'dashed', padding: 24, alignItems: 'center' }}
            >
              <Text style={{ fontSize: 32, marginBottom: 8 }}>🎯</Text>
              <Syne size={14} style={{ color: t.text, marginBottom: 4 }}>No Outings Yet</Syne>
              <Sans size={12} color={t.textDim}>Tap to create your first outing</Sans>
            </Pressable>
          )}
        </View>

        {/* ── My Posts ────────────────────────────────────── */}
        <View style={{ marginTop: 20 }}>
          <SectionTitle label={`Posts (${myPosts.length})`} t={t} />
          {myPosts.length > 0 ? myPosts.slice(0, 3).map((post) => (
            <Pressable key={post.id} accessibilityRole="button" accessibilityLabel={`Open post by ${post.user}`} onPress={() => go('PostDetails', { postId: post.id, sharedPost: post, sharedFor: sessionUserId })} style={{ borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 14, marginBottom: 8 }}>
              <Sans size={13} color={t.text} style={{ lineHeight: 19, marginBottom: 8 }} numberOfLines={3}>{post.text || (post.mediaKind === 'video' ? 'Video' : 'Photo')}</Sans>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Sans size={10} color={t.textDim}>{post.time}</Sans>
                <Sans size={10} color={t.textDim}>❤️ {post.likes}</Sans>
                <Sans size={10} color={t.textDim}>💬 {post.comments}</Sans>
              </View>
            </Pressable>
          )) : (
            <Pressable
              onPress={() => nav.navigate('FeedTab' as never, { openComposer: true } as never)}
              style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderStyle: 'dashed', padding: 20, alignItems: 'center' }}
            >
              <Text style={{ fontSize: 24, marginBottom: 6 }}>📝</Text>
              <Sans size={12} color={t.textDim}>Tap to create your first post</Sans>
            </Pressable>
          )}
        </View>

        {/* ── Saved ──────────────────────────────────────── */}
        <View style={{ marginTop: 20 }}>
          <SectionTitle label={`Saved (${savedPosts.length})`} t={t} />
          {mySavedPosts.length > 0 ? mySavedPosts.slice(0, 2).map((post) => (
            <Pressable key={post.id} accessibilityRole="button" accessibilityLabel={`Open post by ${post.user}`} onPress={() => go('PostDetails', { postId: post.id, sharedPost: post, sharedFor: sessionUserId })} style={{ borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 14, marginBottom: 8 }}>
              <Sans size={13} color={t.text} style={{ lineHeight: 19 }} numberOfLines={2}>{post.text || (post.mediaKind === 'video' ? 'Video' : 'Photo')}</Sans>
              <Sans size={10} color={t.textDim} style={{ marginTop: 6 }}>🔖 Saved · {post.time}</Sans>
            </Pressable>
          )) : (
            <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 20, alignItems: 'center' }}>
              <Text style={{ fontSize: 24, marginBottom: 6 }}>🔖</Text>
              <Sans size={12} color={t.textDim}>Save posts from the feed to find them here</Sans>
            </View>
          )}
        </View>

        {/* ── Activity Log ───────────────────────────────── */}
        {profile.recent.length > 0 ? (
          <View style={{ marginTop: 20 }}>
            <SectionTitle label="Activity Log" t={t} />
            <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
              {profile.recent.map((entry, i) => (
                <View key={entry.event} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: i < profile.recent.length - 1 ? 1 : 0, borderBottomColor: t.border }}>
                  <View style={{ flex: 1 }}>
                    <Sans size={13} weight="500" color={t.text}>{entry.event}</Sans>
                    <Sans size={10} color={t.textDim}>{entry.date}</Sans>
                  </View>
                  <View style={{ backgroundColor: t.bg, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Sans size={11} weight="700" color={t.text}>+{entry.pts} XP</Sans>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* ── Settings ───────────────────────────────────── */}
        <View onLayout={event => { settingsY.current = event.nativeEvent.layout.y; }} style={{ marginTop: 24 }}>
          <SectionTitle label="Settings" t={t} />
          <View style={{ backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
            {/* Appearance */}
            <SettingsRow icon={theme === 'dark' ? '☀️' : '🌙'} label={theme === 'dark' ? 'Light Mode' : 'Dark Mode'} onPress={toggle} right={
              <View style={{ width: 42, height: 24, borderRadius: 12, backgroundColor: theme === 'dark' ? t.text : t.bg, borderWidth: 1, borderColor: t.border, justifyContent: 'center', paddingHorizontal: 2 }}>
                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: theme === 'dark' ? t.bg : t.textDim, alignSelf: theme === 'dark' ? 'flex-end' : 'flex-start' }} />
              </View>
            } t={t} />

            {/* Account */}
            <SettingsRow icon="👤" label="Edit Profile" onPress={() => go('EditProfile')} t={t} />
            <SettingsRow icon="📋" label="My Outings" onPress={() => go('MyOutings')} t={t} />
            <SettingsRow icon="🔔" label="Notifications" onPress={() => go('Notifications')} t={t} />

            <SettingsRow icon="📲" label="Device notifications" onPress={openPushSettings} t={t} />

            <SettingsRow icon="🔒" label="Privacy" onPress={showPrivacy} t={t} />
            <SettingsRow icon="✦" label="Personalized discovery" onPress={openRecommendations} t={t} />
            <SettingsRow icon="🛡️" label="Blocked Users" onPress={showBlocked} t={t} />

            {/* Social */}
            <SettingsRow icon="📨" label="Invite Friends" onPress={async () => {
              void shareContent('invite');
            }} t={t} />

            <SettingsRow icon="✉" label="Contact support" t={t} onPress={() => {
              void Linking.openURL('mailto:support@outing.app?subject=Outing%20support').catch(() =>
                setPrompt({ visible: true, title: 'Contact support', message: 'Email support@outing.app from your preferred mail app.' }));
            }} />
            <SettingsRow icon="⚙" label="System permissions" t={t} onPress={() => {
              void Linking.openSettings().catch(() => setPrompt({ visible: true, title: 'System permissions', message: 'Open Outing in your phone’s app settings to manage permissions.' }));
            }} />
            {/* Danger zone */}
            <SettingsRow icon="🚪" label="Sign Out" danger onPress={() => setPrompt({ visible: true, title: 'Sign out?', message: 'Sign out of Outing on this device?' })} t={t} />
          </View>

          {/* App version */}
          <Sans size={10} color={t.textDim} style={{ textAlign: 'center', marginTop: 16 }}>
            Outing v1.0.0 · Made with ❤️
          </Sans>
        </View>

      </ScrollView>

      <Modal visible={!!blockedList} onRequestClose={() => setBlockedList(null)} animationType="slide">
        <View style={{ flex: 1, backgroundColor: t.bg }}>
          <Header title="Blocked members" back onBack={() => setBlockedList(null)} showNotification={false} />
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            {blocked.length === 0 && <Sans size={14} color={t.textDim}>No blocked members.</Sans>}
            {blocked.map(id => {
              const uid = blockedList?.targets.find(target => stableUserIdFromUuid(target) === id);
              return <SettingsRow key={id} t={t} icon="👤" label={`Unblock member ${uid ? uid.slice(0, 8) : id}`} onPress={async () => {
                if (uid && sessionUserId) {
                  if (!await applySocialAction(sessionUserId, uid, 'unblock')) {
                    setBlockedList(null);
                    setPrompt({ visible: true, title: 'Update failed', message: 'Could not unblock this member.' });
                  }
                } else {
                  useAppStore.setState(state => ({ blockedUsers: state.blockedUsers.filter(member => member !== id) }));
                }
              }} />;
            })}
          </ScrollView>
        </View>
      </Modal>

      <CustomPrompt visible={pushPreference !== null} title="Device notifications"
        message={pushPreference ? 'This account is enrolled for push notifications on this device.' : 'Enable alerts on this device. You can change Android or iOS notification permissions in System permissions.'}
        primaryAction={pushBusy ? 'Saving...' : pushPreference ? 'Disable' : 'Enable'} secondaryAction="Close"
        onPrimary={changePush} onSecondary={() => setPushPreference(null)} onClose={() => setPushPreference(null)} />

      <CustomPrompt visible={recommendationChoice !== null} title="Personalized discovery"
        message={recommendationChoice ? 'Turning this off deletes your learned activity preferences.' : 'Use your likes, comments, saves, shares, outing views and RSVPs to learn which activities you prefer. If your location is missing, discovery can use your approximate city from your internet connection.'}
        primaryAction={recommendationBusy ? 'Saving…' : recommendationChoice ? 'Turn off and clear' : 'Turn on'}
        secondaryAction="Cancel" onPrimary={saveRecommendations} onSecondary={() => setRecommendationChoice(null)} onClose={() => setRecommendationChoice(null)} />
      <CustomPrompt visible={!!privacy} title="Profile visibility"
        message={privacy?.hidden ? 'Your profile is hidden from other members in people search and profile lookups.' : 'Other members can find and open your profile.'}
        primaryAction={privacyBusy ? 'Saving...' : privacy?.hidden ? 'Show my profile' : 'Hide my profile'}
        secondaryAction="Close" onPrimary={changePrivacy} onSecondary={() => setPrivacy(null)} onClose={() => setPrivacy(null)} />

      <CustomPrompt
        visible={prompt.visible}
        title={prompt.title}
        message={prompt.message}
        primaryAction={prompt.title === 'Sign out?' ? 'Sign Out' : 'Close'}
        secondaryAction={prompt.title === 'Sign out?' ? 'Cancel' : undefined}
        onPrimary={async () => {
          if (prompt.title === 'Sign out?') {
            // Supabase also removes session-linked registrations when sign-out revokes the session.
            if (sessionUserId && await pushEnabled(sessionUserId).catch(() => false)) {
              await setPushEnabled(sessionUserId, false).catch(() => {});
            }
            const result = await signOut();
            if (result.error) {
              setPrompt({ visible: true, title: 'Sign out failed', message: result.error });
              return;
            }
          }
          setPrompt((p) => ({ ...p, visible: false }));
        }}
        onSecondary={prompt.title === 'Sign out?' ? () => setPrompt((p) => ({ ...p, visible: false })) : undefined}
        onClose={() => setPrompt((p) => ({ ...p, visible: false }))}
      />
    </View>
  );
}



