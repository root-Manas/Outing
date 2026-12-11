import { supabase } from '../../lib/supabaseClient.ts';
import { normalizeMediaUrl } from '../../store/appStore.ts';

export type ProfileSection = 'Posts' | 'Outings' | 'Attended' | 'Followers' | 'Following';
export type ProfileItem =
  | {
      kind: 'post';
      id: number;
      stamp: string;
      text: string;
      media: string;
      video: boolean;
      likes: number;
      comments: number;
    }
  | {
      kind: 'outing';
      id: number;
      stamp: string;
      title: string;
      place: string;
      going: number;
      max: number | null;
      status: string;
    }
  | { kind: 'person'; id: string; name: string; username: string; avatar: string };

export type ProfileSummary = {
  id: string;
  name: string;
  username: string | null;
  city: string | null;
  bio: string | null;
  avatar_url: string | null;
  activities: string[];
  joined_at: string;
  followers_count: number;
  following_count: number;
  posts_count: number;
  hosted_count: number;
};

export type MyProfileStats = {
  points: number;
  skill_level: string;
  sessions: number;
  streak: number;
  city_rank: number;
  attended_count: number;
  recent: { event: string; pts: number; date: string }[];
};

export async function myProfileStats(): Promise<MyProfileStats | null> {
  const { data, error } = await supabase.rpc('get_my_profile_stats_v1');
  if (error) {
    if (error.code === 'PGRST202') return null;
    throw error;
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    points: Number(row.points) || 0,
    skill_level: typeof row.skill_level === 'string' && row.skill_level ? row.skill_level : 'newcomer',
    sessions: Number(row.sessions) || 0,
    streak: Number(row.streak) || 0,
    city_rank: Number(row.city_rank) || 0,
    attended_count: Number(row.attended_count) || 0,
    recent: Array.isArray(row.recent) ? row.recent : [],
  };
}

export type UserProfileStats = {
  points: number;
  skill_level: string;
  sessions: number;
  streak: number;
};

export async function userProfileStats(userId: string): Promise<UserProfileStats | null> {
  const { data, error } = await supabase.rpc('get_user_profile_stats_v1', { p_user_id: userId });
  if (error) {
    if (error.code === 'PGRST202') return null;
    throw error;
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    points: Number(row.points) || 0,
    skill_level: typeof row.skill_level === 'string' && row.skill_level ? row.skill_level : 'newcomer',
    sessions: Number(row.sessions) || 0,
    streak: Number(row.streak) || 0,
  };
}

export async function profileSummary(owner: string): Promise<ProfileSummary | null> {
  const { data, error } = await supabase.rpc('get_profile_summary_v1', { p_user_id: owner });
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Profile summary unavailable');
  return data[0] ?? null;
}

export async function profilePage(
  owner: string,
  section: ProfileSection,
  after?: ProfileItem,
  query?: string,
): Promise<ProfileItem[]> {
  if (section === 'Followers' || section === 'Following') {
    const trimmed = query?.trim() || '';
    const { data, error } = await supabase.rpc('get_member_connections_v1', {
      p_user_id: owner,
      p_kind: section.toLowerCase(),
      p_query: trimmed || null,
      p_after: after?.id ?? null,
    });
    if (error && error.code === 'PGRST202') {
      const legacy = await supabase.rpc('get_profile_connections_v1', {
        p_user_id: owner,
        p_kind: section.toLowerCase(),
        p_after: after?.id ?? null,
      });
      if (legacy.error || !Array.isArray(legacy.data)) throw new Error('Connections unavailable');
      const rows = legacy.data.map(row => ({
        kind: 'person' as const,
        id: row.id,
        name: row.name || row.username || 'Member',
        username: row.username || '',
        avatar: normalizeMediaUrl(row.avatar_url),
      }));
      if (!trimmed) return rows;
      const q = trimmed.toLowerCase();
      return rows.filter(r => r.name.toLowerCase().includes(q) || r.username.toLowerCase().includes(q));
    }
    if (error || !Array.isArray(data)) throw new Error('Connections unavailable');
    return data.map(row => ({
      kind: 'person',
      id: row.id,
      name: row.name || row.username || 'Member',
      username: row.username || '',
      avatar: normalizeMediaUrl(row.avatar_url),
    }));
  }
  const params = {
    p_before: after && 'stamp' in after ? after.stamp : null,
    p_before_id: after?.id ?? null,
  };
  if (section === 'Attended') {
    const { data, error } = await supabase.rpc('get_profile_attended_outings_v1', params);
    if (error) {
      if (error.code === 'PGRST202') return [];
      throw new Error('Attended outings unavailable');
    }
    if (!Array.isArray(data)) throw new Error('Attended outings unavailable');
    return data.map(row => ({
      kind: 'outing',
      id: row.id,
      stamp: row.start_time,
      title: row.title,
      place: row.location_name || '',
      going: row.attendance_count,
      max: row.max_attendees,
      status: row.status,
    }));
  }
  const { data, error } = await supabase.rpc(
    section === 'Posts' ? 'get_profile_posts_v1' : 'get_profile_outings_v1',
    { p_user_id: owner, ...params },
  );
  if (error || !Array.isArray(data)) throw new Error('Profile content unavailable');
  return section === 'Posts'
    ? data.map(row => ({
        kind: 'post',
        id: row.id,
        stamp: row.created_at,
        text: row.text || '',
        media: normalizeMediaUrl(row.media_url),
        video: row.media_kind === 'video',
        likes: row.likes_count,
        comments: row.comments_count,
      }))
    : data.map(row => ({
        kind: 'outing',
        id: row.id,
        stamp: row.start_time,
        title: row.title,
        place: row.location_name || '',
        going: row.attendance_count,
        max: row.max_attendees,
        status: row.status,
      }));
}
