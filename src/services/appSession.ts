import type { Session } from '@supabase/supabase-js';
import { mapAccountProfile, stableUserIdFromUuid, useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';
import { ensureValidSession } from './supabaseRequest';

type RestoreStatus = 'signedIn' | 'signedOut' | 'unavailable';

let revision = 0;

export async function restoreAppSession(freshSession?: Session): Promise<RestoreStatus> {
  const attempt = ++revision;
  try {
    const result = freshSession ? { ok: true as const, session: freshSession } : await ensureValidSession();
    if (attempt !== revision) return 'unavailable';
    if (!result.ok) {
      if (!result.invalid) return 'unavailable';
      useAppStore.getState().resetStore();
      if (result.reason !== 'missing_session') await supabase.auth.signOut({ scope: 'local' });
      return 'signedOut';
    }

    const { session } = result;
    const uid = session.user.id;
    const previous = useAppStore.getState();
    const sameOwner = previous.currentUserUid === uid;
    if (!sameOwner) previous.resetStore();
    const preferences = !sameOwner ? useAppStore.getState().localPreferencesByOwner[uid] : undefined;
    useAppStore.setState({ ...preferences, session, currentUserUid: uid, currentUserId: stableUserIdFromUuid(uid) });
    if (sameOwner && previous.onboardingComplete) return 'signedIn';

    const { data, error } = await supabase.rpc('get_my_onboarding_state_v1');
    if (attempt !== revision || useAppStore.getState().session?.user?.id !== uid) return 'unavailable';
    if (error || data?.profile?.id !== uid || !Array.isArray(data.activities)) return 'unavailable';
    useAppStore.setState(state => ({
      profile: mapAccountProfile(state.profile, data.profile, data.activities, session.user.email),
      onboardingComplete: !!data.profile.onboarding_completed_at,
    }));
    return 'signedIn';
  } catch {
    return 'unavailable';
  }
}
