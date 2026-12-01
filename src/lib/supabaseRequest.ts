import { supabase } from './supabaseClient.ts';
import type { AuthError, Session } from '@supabase/supabase-js';

let refreshInFlight: Promise<{ data: { session: Session | null }; error: AuthError | null }> | null = null;

const isAuthSessionError = (error: any): boolean => {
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

const refreshSessionResult = async () => {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = supabase.auth.refreshSession();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
};

export const refreshSessionSingleFlight = async (): Promise<boolean> => {
  const { data, error } = await refreshSessionResult();
  return !error && !!data?.session;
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

type SessionCheck = { ok: true; session: Session } | { ok: false; reason: string; invalid: boolean };

const sessionFailure = (error: AuthError): SessionCheck => ({
  ok: false,
  reason: error.message,
  invalid: isAuthSessionError(error)
    || error.code === 'refresh_token_not_found'
    || error.code === 'refresh_token_already_used'
    || error.code === 'session_not_found'
    || error.code === 'user_not_found',
});

export const ensureValidSession = async (cachedSession?: Session): Promise<SessionCheck> => {
  const auth = supabase.auth;
  const { data, error: sessionError } = cachedSession ? { data: { session: cachedSession }, error: null } : await auth.getSession();
  if (sessionError) return sessionFailure(sessionError);
  if (!data?.session) return { ok: false, reason: 'missing_session', invalid: true };

  const { data: verified, error } = await auth.getUser(data.session.access_token);
  if (!error) {
    if (verified?.user?.id !== data.session.user.id) return { ok: false, invalid: true, reason: 'user_mismatch' };
    return { ok: true, session: data.session };
  }
  if (!isAuthSessionError(error)) return sessionFailure(error);

  const refreshed = await refreshSessionResult();
  if (refreshed.error) return sessionFailure(refreshed.error);
  if (!refreshed.data.session) return { ok: false, reason: 'missing_session', invalid: true };

  const after = await auth.getUser(refreshed.data.session.access_token);
  if (after.error) return sessionFailure(after.error);
  if (after.data?.user?.id !== refreshed.data.session.user.id) return { ok: false, invalid: true, reason: 'user_mismatch' };
  return { ok: true, session: refreshed.data.session };
};
