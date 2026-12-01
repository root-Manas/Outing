import type { Session } from '@supabase/supabase-js';
import { mapAccountProfile, stableUserIdFromUuid, useAppStore } from '../../store/appStore.ts';
import { supabase } from '../../lib/supabaseClient.ts';
import { ensureValidSession } from '../../lib/supabaseRequest.ts';

type RestoreStatus = 'signedIn' | 'signedOut' | 'unavailable';

let revision = 0;

export function watchAppSession(onStatus: (status: RestoreStatus | 'checking') => void) {
  let active = true;
  let eventId = 0;
  let restoredUid: string | undefined;
  let deferred: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  function cancelRestore() {
    eventId++;
    revision++;
    if (deferred !== undefined) clearTimeout(deferred);
    if (deadline !== undefined) clearTimeout(deadline);
    deadline = undefined;
  }
  function armDeadline() {
    if (deadline !== undefined) return;
    deadline = setTimeout(() => {
      deadline = undefined;
      cancelRestore();
      onStatus('unavailable');
    }, 20000);
  }
  armDeadline();
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (!active || event === 'PASSWORD_RECOVERY' || event === 'USER_UPDATED') return;
    const currentUid = useAppStore.getState().session?.user?.id;
    if (session && restoredUid === session.user.id && currentUid === restoredUid) {
      useAppStore.setState({ session });
      return;
    }
    cancelRestore();
    restoredUid = undefined;
    const currentEvent = eventId;
    if (!session && (event === 'INITIAL_SESSION' || event === 'SIGNED_OUT')) {
      const state = useAppStore.getState();
      if (state.currentUserUid || state.session || state.onboardingComplete) state.resetStore();
      onStatus('signedOut');
      return;
    }
    if (!session || session.user.id !== currentUid) onStatus('checking');
    armDeadline();
    deferred = setTimeout(async () => {
      const status = await restoreAppSession(event === 'SIGNED_IN' && session ? session : undefined,
        event === 'INITIAL_SESSION' && session ? session : undefined);
      if (!active || eventId !== currentEvent) return;
      if (deadline !== undefined) clearTimeout(deadline);
      deadline = undefined;
      if (status === 'signedIn') restoredUid = useAppStore.getState().session?.user?.id;
      onStatus(status);
    }, 0);
  });
  return () => {
    active = false;
    cancelRestore();
    if (deadline !== undefined) clearTimeout(deadline);
    data.subscription.unsubscribe();
  };
}

export async function restoreAppSession(freshSession?: Session, cachedSession?: Session): Promise<RestoreStatus> {
  const attempt = ++revision;
  try {
    const result = freshSession ? { ok: true as const, session: freshSession } : await ensureValidSession(cachedSession);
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
