import { AuthClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';
import { supabase } from '../../lib/supabaseClient.ts';
import { Validation } from '../../lib/validation.ts';
import { useAppStore } from '../../store/appStore.ts';

async function sessionRequest(owner: string, path: 'user' | 'reauthenticate', body?: {password: string; nonce?: string}) {
  const {data, error} = await supabase.auth.getSession();
  if (error || !data.session || data.session.user.id !== owner || useAppStore.getState().session?.user.id !== owner) {
    throw new Error('Your account changed. Please sign in again.');
  }
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 20000);
  try {
    const response = await fetch(SUPABASE_URL + '/auth/v1/' + path, {
      method: body ? 'PUT' : 'GET',
      headers: {apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + data.session.access_token, 'Content-Type':'application/json', 'X-Supabase-Api-Version':'2024-01-01'},
      body: body ? JSON.stringify(body) : undefined,
      signal: abort.signal,
    });
    if (response.ok) return;
    const failure = await response.json().catch(() => ({}));
    if (path === 'user' && (failure.code ?? failure.error_code) === 'reauthentication_needed') return 'needs-code';
    throw new Error(failure.msg || failure.message || 'The account change could not be completed. Try again.');
  } finally { clearTimeout(timeout); }
}

export async function sendPasswordChangeCode(owner: string) {
  await sessionRequest(owner, 'reauthenticate');
}

export async function changeAccountCredential(owner: string, credential: 'email' | 'password', currentPassword: string, value: string, nonce?: string) {
  const email = useAppStore.getState().session?.user.email;
  if (!email || useAppStore.getState().session?.user.id !== owner) throw new Error('Please sign in again.');
  const next = credential === 'email' ? value.trim() : value;
  const invalid = Validation[credential](next).error;
  if (invalid) throw new Error(invalid);
  if (!currentPassword) throw new Error('Enter your current password.');
  if (credential === 'email' && next.toLowerCase() === email.toLowerCase()) throw new Error('Enter a different email address.');
  if (credential === 'password' && next === currentPassword) throw new Error('Choose a different password.');

  const verifier = new AuthClient({
    url: SUPABASE_URL + '/auth/v1',
    headers: {apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY},
    storageKey: 'outing-account-verification', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
  });
  const verification = await verifier.signInWithPassword({email, password: currentPassword});
  try {
    if (verification.error || verification.data.user?.id !== owner) throw new Error('Could not verify your current password.');
    if (useAppStore.getState().session?.user.id !== owner) throw new Error('Your account changed. Try again.');
    if (credential === 'password') {
      const status = await sessionRequest(owner, 'user', {password: next, ...(nonce ? {nonce} : {})});
      if (status === 'needs-code') {
        if (nonce) throw new Error('The verification code was rejected. Request a new code.');
        await sendPasswordChangeCode(owner);
        return 'needs-code';
      }
      return;
    }
    const {error} = await verifier.updateUser({email: next});
    if (error) throw new Error(error.message);
  } finally {
    if (verification.data.session) await verifier.signOut({scope: 'local'}).catch(() => {});
  }
}
