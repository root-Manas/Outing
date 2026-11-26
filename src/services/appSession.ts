import { stableUserIdFromUuid, useAppStore } from '../store/appStore';
import { supabase } from './supabaseClient';
import { ensureValidSession } from './supabaseRequest';

type RestoreStatus = 'signedIn' | 'signedOut' | 'unavailable';

let pendingRestore: Promise<RestoreStatus> = Promise.resolve('signedOut');

function clearAccount() {
  const store = useAppStore.getState();
  store.resetStore();
  store.clearErrors();
}

export function restoreAppSession(): Promise<RestoreStatus> {
  // An older bootstrap must finish before another account's data is loaded.
  pendingRestore = pendingRestore.then(async (): Promise<RestoreStatus> => {
    try {
      const result = await ensureValidSession();
      if (!result.ok) {
        if (!result.invalid) return 'unavailable';
        clearAccount();
        if (result.reason !== 'missing_session') {
          await supabase.auth.signOut({ scope: 'local' });
        }
        return 'signedOut';
      }

      const { session } = result;
      const uid = session.user.id;
      const state = useAppStore.getState();
      if (state.currentUserUid !== uid) clearAccount();
      useAppStore.setState({
        session,
        currentUserUid: uid,
        currentUserId: stableUserIdFromUuid(uid),
      });
      const sync = useAppStore.getState().syncBackendData();
      if (state.currentUserUid === uid && state.onboardingComplete) {
        // This account's cached profile can render while outings and chat refresh.
        void sync.catch(() => {});
      } else {
        await sync;
      }
      return 'signedIn';
    } catch {
      return 'unavailable';
    }
  });
  return pendingRestore;
}
