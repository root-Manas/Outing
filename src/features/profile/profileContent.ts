import { supabase } from '../../lib/supabaseClient.ts';
import { normalizeMediaUrl } from '../../store/appStore.ts';

export type ProfileSection = 'Posts' | 'Outings' | 'Followers' | 'Following';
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
): Promise<ProfileItem[]> {
  if (section === 'Followers' || section === 'Following') {
    const { data, error } = await supabase.rpc('get_profile_connections_v1', {
      p_user_id: owner,
      p_kind: section.toLowerCase(),
      p_after: after?.id ?? null,
    });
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
    p_user_id: owner,
    p_before: after && 'stamp' in after ? after.stamp : null,
    p_before_id: after?.id ?? null,
  };
  const { data, error } = await supabase.rpc(
    section === 'Posts' ? 'get_profile_posts_v1' : 'get_profile_outings_v1',
    params,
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
