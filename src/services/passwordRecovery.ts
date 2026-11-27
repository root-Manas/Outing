import { AuthClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';

export function createPasswordRecovery() {
  // A recovery OTP creates a session. Keep it outside the app's persisted
  // login client so PASSWORD_RECOVERY cannot open another account's home.
  const auth = new AuthClient({
    url: SUPABASE_URL + '/auth/v1',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
    storageKey: 'outing-password-recovery',
    persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
  });
  let closed = false;
  let verified = false;
  const forget = () => { void auth.signOut({ scope: 'local' }).catch(() => {}); };

  return {
    async request(email: string) {
      const { error } = await auth.resetPasswordForEmail(email);
      if (!error) return;
      // Recipient-specific responses must not reveal which email addresses have accounts.
      if (['user_not_found', 'user_banned', 'email_not_confirmed', 'over_email_send_rate_limit'].includes(error.code || '')) return;
      if (error.code === 'over_request_rate_limit') throw new Error('Too many requests. Wait a while before trying again.');
      throw new Error('Couldn’t request a code. Try again shortly.');
    },
    async verify(email: string, token: string) {
      const { data, error } = await auth.verifyOtp({ email, token, type: 'recovery' });
      if (closed || error || !data.session || data.user?.email?.toLowerCase() !== email) {
        if (data.session) forget();
        throw new Error(error && (!error.status || error.status >= 500) ? 'Couldn’t check the code. Try again.' : 'That code is incorrect or expired. Try again or request a new one.');
      }
      verified = true;
    },
    async update(password: string) {
      if (closed || !verified) throw new Error('Request a new code to reset your password.');
      const { data, error } = await auth.updateUser({ password });
      if (error || !data.user) {
        if (error?.code === 'same_password') throw new Error('Choose a different password.');
        if (error?.code === 'weak_password') throw new Error('Use a stronger password with upper and lowercase letters, a number and a symbol.');
        if (error?.status === 401 || error?.status === 403) throw new Error('Your reset session expired. Go back and request a new code.');
        throw new Error('Couldn’t update your password. Try again.');
      }
      verified = false;
      forget();
    },
    close() {
      closed = true;
      if (verified) { verified = false; forget(); }
    },
  };
}
