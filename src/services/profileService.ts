import { useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';
import { resolveActivityIds } from './activityService';
import { withAuthRetry } from './supabaseRequest';

type Profile = ReturnType<typeof useAppStore.getState>['profile'];

export async function saveProfileEdits(owner: string, patch: Partial<Profile>): Promise<boolean> {
  if (!owner || useAppStore.getState().session?.user?.id !== owner) return false;
  try {
    const normalized = patch.activities ? { ...patch, activities: await resolveActivityIds(owner, patch.activities) } : patch;
    const { error } = await withAuthRetry(() => supabase.rpc('update_my_profile_v1', {
      p_owner: owner,
      p_patch: normalized,
    }));
    if (error || useAppStore.getState().session?.user?.id !== owner) return false;
    useAppStore.setState(state => ({ profile: { ...state.profile, ...normalized } }));
    return true;
  } catch {
    return false;
  }
}
