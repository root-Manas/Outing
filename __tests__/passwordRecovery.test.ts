import { AuthClient } from '@supabase/supabase-js';
import { createPasswordRecovery } from '../src/features/auth/passwordRecovery.ts';

jest.mock('@supabase/supabase-js', () => ({ AuthClient: jest.fn() }));
const mockClient = AuthClient as unknown as jest.Mock;
const email = 'sam@example.com';
const good = { data: { user: { email }, session: { access_token: 'temporary' } }, error: null };
const fail = (code: string, status = 400) => ({ data: { session: null, user: null }, error: { code, status } });
const auth = {
  resetPasswordForEmail: jest.fn(), verifyOtp: jest.fn(), updateUser: jest.fn(), signOut: jest.fn(),
};
beforeEach(() => {
  jest.resetAllMocks();
  mockClient.mockImplementation(() => auth);
  auth.signOut.mockResolvedValue({ error: null });
});

test('uses a dedicated memory-only client; known and unknown recipients get the same next step', async () => {
  const r = createPasswordRecovery();
  expect(mockClient).toHaveBeenCalledWith(expect.objectContaining({ persistSession: false, autoRefreshToken: false,
    detectSessionInUrl: false, storageKey: 'outing-password-recovery' }));
  auth.resetPasswordForEmail.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce(fail('user_not_found'));
  await expect(r.request(email)).resolves.toBeUndefined();
  await expect(r.request('other@example.com')).resolves.toBeUndefined();
});

test('an invalid or expired code cannot change a password; a valid retry can', async () => {
  const r = createPasswordRecovery();
  auth.verifyOtp.mockResolvedValueOnce(fail('otp_expired')).mockResolvedValueOnce(good);
  await expect(r.verify(email, '123456')).rejects.toThrow('incorrect or expired');
  await expect(r.update('secret')).rejects.toThrow('Request a new code');
  expect(auth.updateUser).not.toHaveBeenCalled();
  await r.verify(email, '345678');
  expect(auth.verifyOtp).toHaveBeenLastCalledWith({ type: 'recovery', email, token: '345678' });
  auth.updateUser.mockResolvedValueOnce(fail('same_password')).mockResolvedValueOnce(good);
  await expect(r.update('previous')).rejects.toThrow('different password');
  await r.update('new password');
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  await expect(r.update('again')).rejects.toThrow('Request a new code');
});

test('closing while verification is in flight discards the returned session', async () => {
  const r = createPasswordRecovery();
  let complete!: (value: typeof good) => void;
  auth.verifyOtp.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  const pending = r.verify(email, '123456');
  r.close();
  complete(good);
  await expect(pending).rejects.toThrow();
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  expect(auth.updateUser).not.toHaveBeenCalled();
});

test('a mismatched recovery identity is rejected and its session is closed', async () => {
  const r = createPasswordRecovery();
  auth.verifyOtp.mockResolvedValue({ ...good, data: { ...good.data, user: { email: 'other@example.com' } } });
  await expect(r.verify(email, '123456')).rejects.toThrow();
  await expect(r.update('secret')).rejects.toThrow();
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

test('sending failures remain retryable', async () => {
  const r = createPasswordRecovery();
  auth.resetPasswordForEmail.mockResolvedValueOnce(fail('unexpected_failure', 500)).mockResolvedValueOnce({ error: null });
  await expect(r.request(email)).rejects.toThrow('Try again shortly');
  await expect(r.request(email)).resolves.toBeUndefined();
});

test.each<[string, number, string]>([
  ['email_address_not_authorized', 403, 'Couldn’t request a code'],
  ['over_request_rate_limit', 429, 'Too many requests'],
])('reports an operational failure for %s', async (code, status, message) => {
  auth.resetPasswordForEmail.mockResolvedValueOnce(fail(code, status));
  await expect(createPasswordRecovery().request(email)).rejects.toThrow(message);
});

test('keeps recipient-specific cooldowns private', async () => {
  auth.resetPasswordForEmail.mockResolvedValueOnce(fail('over_email_send_rate_limit', 429));
  await expect(createPasswordRecovery().request(email)).resolves.toBeUndefined();
});
