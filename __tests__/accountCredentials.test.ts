import {AuthClient} from '@supabase/supabase-js';
import {supabase} from '../src/lib/supabaseClient.ts';
import {useAppStore} from '../src/store/appStore.ts';
import {changeAccountCredential} from '../src/features/profile/accountCredentials.ts';

jest.mock('@supabase/supabase-js', () => ({AuthClient:jest.fn()}));
jest.mock('../src/lib/supabaseClient.ts', () => ({supabase:{auth:{getSession:jest.fn()}}}));
jest.mock('../src/store/appStore.ts', () => ({useAppStore:{getState:jest.fn()}}));

const fetchMock = jest.fn();
const originalFetch = global.fetch;
afterEach(() => {global.fetch = originalFetch;});
const auth = {signInWithPassword:jest.fn(), updateUser:jest.fn(), signOut:jest.fn()};
const current = {session:{user:{id:'owner', email:'owner@example.com'}}};
beforeEach(() => {
  jest.resetAllMocks();
  global.fetch = fetchMock;
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({data:{session:{user:{id:'owner'},access_token:'mobile-session'}}});
  fetchMock.mockResolvedValue({ok:true});
  (AuthClient as unknown as jest.Mock).mockImplementation(() => auth);
  (useAppStore.getState as jest.Mock).mockReturnValue(current);
  auth.signInWithPassword.mockResolvedValue({data:{user:{id:'owner'},session:{}}});
  auth.updateUser.mockResolvedValue({error:null});
  auth.signOut.mockResolvedValue({error:null});
});

it('requires proof of the current password for email changes', async () => {
  auth.signInWithPassword.mockResolvedValue({error:{message:'invalid'},data:{session:null}});
  await expect(changeAccountCredential('owner','email','wrong','new@example.com')).rejects.toThrow('verify');
  expect(auth.updateUser).not.toHaveBeenCalled();
});

it('discards a verification when the active account changes before the update', async () => {
  (useAppStore.getState as jest.Mock).mockReturnValueOnce(current).mockReturnValueOnce(current)
    .mockReturnValue({session:{user:{id:'other'}}});
  await expect(changeAccountCredential('owner','password','old','BetterPass5!')).rejects.toThrow('account changed');
  expect(auth.updateUser).not.toHaveBeenCalled();
  expect(auth.signOut).toHaveBeenCalledWith({scope:'local'});
});

it('uses a fresh memory-only session for the matching account and clears it afterward', async () => {
  await changeAccountCredential('owner','email','current','new@example.com');
  expect(AuthClient).toHaveBeenCalledWith(expect.objectContaining({persistSession:false,autoRefreshToken:false}));
  expect(auth.updateUser).toHaveBeenCalledWith({email:'new@example.com'});
  expect(auth.signOut).toHaveBeenCalledWith({scope:'local'});
});

it('changes the password with the mobile session and only signs out the disposable verifier', async () => {
  await changeAccountCredential('owner','password','current','BetterPass5!');
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/v1\/user$/),expect.objectContaining({
    method:'PUT',headers:expect.objectContaining({Authorization:'Bearer mobile-session'}),body:JSON.stringify({password:'BetterPass5!'}),
  }));
  expect(auth.updateUser).not.toHaveBeenCalled();
  expect(auth.signOut).toHaveBeenCalledWith({scope:'local'});
});

it('requests a code when required and retries under the same mobile identity with the nonce', async () => {
  fetchMock.mockResolvedValueOnce({ok:false,json:async () => ({code:'reauthentication_needed'})});
  expect(await changeAccountCredential('owner','password','current','BetterPass5!')).toBe('needs-code');
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/reauthenticate$/),expect.objectContaining({method:'GET'}));
  await changeAccountCredential('owner','password','current','BetterPass5!','123456');
  expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({password:'BetterPass5!',nonce:'123456'});
});

it('never uses a mobile access token belonging to a different account', async () => {
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({data:{session:{user:{id:'other'},access_token:'other-token'}}});
  await expect(changeAccountCredential('owner','password','current','BetterPass5!')).rejects.toThrow('account changed');
  expect(fetchMock).not.toHaveBeenCalled();
});
