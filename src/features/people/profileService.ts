import { useAppStore, normalizeMediaUrl } from '../../store/appStore.ts';
import { supabase } from '../../lib/supabaseClient.ts';
import { resolveActivityIds } from '../activities/activityService.ts';
import { withAuthRetry } from '../../lib/supabaseRequest.ts';

type Profile = ReturnType<typeof useAppStore.getState>['profile'];

export async function writeProfileEdits(owner: string, patch: Partial<Profile>): Promise<string | null> {
  if (!owner || useAppStore.getState().session?.user?.id !== owner) return 'Please sign in again.';
  try {
    const normalized = patch.activities ? { ...patch, activities: await resolveActivityIds(owner, patch.activities) } : patch;
    const { error } = await withAuthRetry(() => supabase.rpc('update_my_profile_v1', {
      p_owner: owner,
      p_patch: normalized,
    }));
    if (error) {
      if (error.code === '23505' && error.message.includes('username')) return 'That username is already taken.';
      if (error.code === '23505' && error.message.includes('phone')) return 'That phone number is already in use.';
      return 'Could not save your profile. Please try again.';
    }
    if (useAppStore.getState().session?.user?.id !== owner) return 'Please sign in again.';
    useAppStore.setState(state => ({ profile: { ...state.profile, ...normalized } }));
    return null;
  } catch {
    return 'Could not save your profile. Check your connection and try again.';
  }
}

interface PublicProfile {
  id: string;
  name: string;
  username: string;
  city: string;
  bio: string;
  avatarUrl: string;
  activities: string[];
}

export async function fetchPublicProfile(uid: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase.rpc('get_user_profile_public_v1', { p_user_id: uid });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return null;
  return {
    id: uid,
    name: row?.name || row?.username || 'Member',
    username: row?.username || 'member',
    city: row?.city || '',
    bio: row?.bio || 'No bio yet.',
    avatarUrl: normalizeMediaUrl(row?.avatar_url),
    activities: Array.isArray(row?.activities) ? row.activities : [],
  };
}

export async function saveProfileEdits(owner: string, patch: Partial<Profile>): Promise<boolean> {
  return (await writeProfileEdits(owner, patch)) === null;
}
