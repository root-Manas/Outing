import { getOrCreateDirectConversationWithFallback, sendChatMessageWithFallback } from '../src/features/chat/chatRpc';
import { supabase } from '../src/lib/supabaseClient';

jest.mock('../src/lib/supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;
beforeEach(() => rpc.mockReset());

it('only sends the idempotency key to the current message RPC', async () => {
  rpc.mockResolvedValueOnce({ error: { code: 'PGRST202' } }).mockResolvedValueOnce({ data: 123 });
  const args = { p_conversation_id: 8, p_text: 'Hello', p_parent_id: 7, p_attachments: [] };
  await expect(sendChatMessageWithFallback(8, 'Hello', { replyToId: 7 }, 'request')).resolves.toMatchObject({ data: 123 });
  expect(rpc.mock.calls).toEqual([
    ['send_chat_message_v3', { ...args, p_client_request_id: 'request' }],
    ['send_chat_message_v1', args],
  ]);
});

it('does not retry a rejected message through the legacy endpoint', async () => {
  const error = { code: '42501' };
  rpc.mockResolvedValueOnce({ error });
  await expect(sendChatMessageWithFallback(8, 'Hello')).rejects.toBe(error);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('uses v2 for legacy direct conversations and returns a numeric ID', async () => {
  rpc.mockResolvedValueOnce({ error: { code: 'PGRST202' } }).mockResolvedValueOnce({ data: '12' });
  await expect(getOrCreateDirectConversationWithFallback('peer')).resolves.toBe(12);
  expect(rpc).toHaveBeenLastCalledWith('get_or_create_direct_conversation_v2', { p_target_user_id: 'peer' });
});
