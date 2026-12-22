import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { LoadingPlaceholder } from '../../components/LoadingPlaceholder.tsx';
import { Header } from '../../components/Header.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { Sans } from '../../components/Wordmark.tsx';
import { supabase } from '../../lib/supabaseClient.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { getRememberedOutingCover, mapAttendanceStatus, localOutingSchedule, normalizeMediaUrl, parseOutingDescription, rememberOutingCover, stableUserIdFromUuid, useAppStore,
  type Group, type Outing, type Post } from '../../store/appStore.ts';

function replaceItem<T extends { id: number }>(items: T[], item: T) {
  return [item, ...items.filter(previous => previous.id !== item.id)];
}

export function SharedItemScreen({ route, navigation }: any) {
  const { t } = useTheme();
  const { kind, id, fromNotification, coverUrl: routeCoverUrl } = route.params;
  const uid = useAppStore(state => state.session?.user.id);
  const [status, setStatus] = useState<'loading' | 'missing' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus('loading');
    async function load() {
      if (!uid) return;
      const { data, error } = await supabase.rpc('get_shared_item_v1', { p_kind: kind, p_id: id });
      if (!active || useAppStore.getState().session?.user.id !== uid) return;
      if ((error || !data) && fromNotification) { navigation.replace('Notifications'); return; }
      if (error) { setStatus('error'); return; }
      if (!data) { setStatus('missing'); return; }
      if (kind === 'post') {
        const post: Post = { id, user: data.author_name || 'Member', authorUserId: data.user_id,
          avatar: (data.author_name || 'ME').slice(0, 2).toUpperCase(), avatarUrl: normalizeMediaUrl(data.author_avatar_url),
          activity: data.activity_id, time: new Date(data.created_at).toLocaleDateString(), text: data.text || '',
          likes: data.likes_count, comments: data.comments_count, likedByUser: data.liked_by_me, location: data.location_name, postArea: useAppStore.getState().posts.find(item => item.id === id)?.postArea,
          mediaUrl: normalizeMediaUrl(data.media_url), mediaKind: data.media_kind, outingId: data.outing_id,
          outingPhase: data.outing_phase === 'post' ? 'post' : data.outing_phase === 'pre' ? 'pre' : undefined };
        useAppStore.setState(state => ({ posts: replaceItem(state.posts, post), likedPosts: { ...state.likedPosts, [id]: data.liked_by_me } }));
        navigation.replace('PostDetails', { postId: id, sharedPost: post, sharedFor: uid });
      } else if (kind === 'outing') {
        const membership = data.host_id === uid ? { data: { status: 'going' }, error: null }
          : await supabase.from('outing_attendees').select('status').eq('outing_id', id).eq('user_id', uid).maybeSingle();
        if (!active || useAppStore.getState().session?.user.id !== uid) return;
        if (membership.error) { if (fromNotification) navigation.replace('Notifications'); else setStatus('error'); return; }
        const member = useAppStore.getState().currentUserId;
        const attendance = membership.data ? mapAttendanceStatus(membership.data.status) : null;
        const description = parseOutingDescription(data.description);
        if (routeCoverUrl) rememberOutingCover(id, routeCoverUrl);
        const resolvedCoverUrl = normalizeMediaUrl(data.cover_url || data.coverUrl || routeCoverUrl)
          || useAppStore.getState().outings.find(item => item.id === id)?.coverUrl
          || getRememberedOutingCover(id)
          || undefined;
        const event: Outing = { id, title: data.title, activity: data.activity_id, group: data.group_name || 'Group',
          groupId: data.group_id, host: data.host_name, hostUserId: data.host_id, createdBy: stableUserIdFromUuid(data.host_id),
          ...localOutingSchedule(data.start_time),
          endTime: typeof data.end_time === 'string' ? data.end_time : undefined,
          joinClosesAt: typeof data.join_closes_at === 'string' ? data.join_closes_at : undefined,
          venuePoint: typeof data.venue_latitude === 'number' && Number.isFinite(data.venue_latitude)
            && typeof data.venue_longitude === 'number' && Number.isFinite(data.venue_longitude)
            && Math.abs(data.venue_latitude) <= 90 && Math.abs(data.venue_longitude) <= 180
            ? { latitude: data.venue_latitude, longitude: data.venue_longitude }
            : useAppStore.getState().outings.find(item => item.id === id)?.venuePoint,
          location: data.location_name || description.location || 'TBD',
          coverUrl: resolvedCoverUrl,
          attendees: data.attendance_count, max: data.max_attendees, visibility: data.is_private ? 'private' : 'public',
          joinMode: data.join_mode, invitedUserIds: attendance === 'invited' ? [member] : [],
          outingDetails: description.details };
        useAppStore.setState(state => {
          const participants = { ...state.outingParticipants[id] };
          if (attendance) participants[member] = attendance;
          else delete participants[member];
          return { outings: replaceItem(state.outings, event), outingParticipants: { ...state.outingParticipants, [id]: participants } };
        });
        navigation.replace('OutingDetails', { outingId: id, sharedOuting: event, sharedFor: uid });
      } else {
        const group: Group = { id, name: data.name, activity: data.activity_id || 'other', open: !data.is_private,
          members: data.members, host: data.host_name || 'Member', nextMeet: '', distance: 0, coHost: null,
          consentRequired: false, outingDetails: data.description || '', customFields: [] };
        useAppStore.setState(state => ({ groups: replaceItem(state.groups, group) }));
        navigation.replace('GroupDetails', { groupId: id, sharedGroup: group, sharedFor: uid });
      }
    }
    void load().catch(() => { if (active && useAppStore.getState().session?.user.id === uid) { if (fromNotification) navigation.replace('Notifications'); else setStatus('error'); } });
    return () => { active = false; };
  }, [kind, id, uid, navigation, attempt, fromNotification, routeCoverUrl]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="Shared link" showNotification={false} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        {status === 'loading' ? <LoadingPlaceholder variant="feed" label="Loading shared item" /> : (
          <Sans color={t.text}>{status === 'missing' ? 'This item is unavailable to your account.' : 'Could not load this link.'}</Sans>
        )}
        {status === 'error' ? <NeoBtn onPress={() => setAttempt(value => value + 1)}>Retry</NeoBtn> : null}
      </View>
    </View>
  );
}
