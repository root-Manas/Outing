import { supabase } from './supabaseClient';

let refreshInFlight: Promise<boolean> | null = null;

export const isAuthSessionError = (error: any): boolean => {
  const status = Number(error?.status || error?.code || 0);
  const message = String(error?.message || error?.error_description || '').toLowerCase();
  if (status === 401) return true;
  return (
    message.includes('jwt')
    || message.includes('unauthorized')
    || message.includes('invalid token')
    || message.includes('auth session')
  );
};

export const refreshSessionSingleFlight = async (): Promise<boolean> => {
  if (refreshInFlight) return refreshInFlight;
  const auth = supabase.auth as any;
  refreshInFlight = (async () => {
    const { data, error } = await auth.refreshSession();
    return !error && !!data?.session;
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
};

export const withAuthRetry = async <T = any>(
  operation: () => PromiseLike<{ data: T; error: any }>,
): Promise<{ data: T; error: any }> => {
  let result = await Promise.resolve(operation());
  if (!result.error || !isAuthSessionError(result.error)) return result;
  const refreshed = await refreshSessionSingleFlight();
  if (!refreshed) return result;
  result = await Promise.resolve(operation());
  return result;
};

const SESSION_EXPIRY_BUFFER_MS = 2 * 60 * 1000;

export const getFreshAccessToken = async (): Promise<string | null> => {
  const auth = supabase.auth as any;
  const { data: sessionData } = await auth.getSession();
  let session = sessionData?.session ?? null;
  if (!session) return null;

  const expiresAtMs = typeof session.expires_at === 'number' ? session.expires_at * 1000 : 0;
  if (!expiresAtMs || (expiresAtMs - Date.now()) <= SESSION_EXPIRY_BUFFER_MS) {
    const refreshed = await refreshSessionSingleFlight();
    if (!refreshed) return session?.access_token ?? null;
    const { data: freshSessionData } = await auth.getSession();
    session = freshSessionData?.session ?? session;
  }

  return session?.access_token ?? null;
};

export const ensureValidSession = async (): Promise<{ ok: boolean; reason?: string }> => {
  const auth = supabase.auth as any;
  const { data } = await auth.getSession();
  if (!data?.session) return { ok: false, reason: 'missing_session' };

  const { error } = await auth.getUser();
  if (!error) return { ok: true };
  if (!isAuthSessionError(error)) return { ok: false, reason: String(error?.message || 'session_check_failed') };

  const refreshed = await refreshSessionSingleFlight();
  if (!refreshed) return { ok: false, reason: String(error?.message || 'invalid_jwt') };

  const after = await auth.getUser();
  if (after.error) return { ok: false, reason: String(after.error?.message || 'invalid_jwt_after_refresh') };
  return { ok: true };
};
