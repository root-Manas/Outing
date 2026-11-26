import { useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';
import { resolveActivityIds } from './activityService';
import { withAuthRetry } from './supabaseRequest';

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

export async function saveProfileEdits(owner: string, patch: Partial<Profile>): Promise<boolean> {
  return (await writeProfileEdits(owner, patch)) === null;
}
