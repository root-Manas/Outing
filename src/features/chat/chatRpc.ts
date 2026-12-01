import { supabase } from '../../lib/supabaseClient.ts';
import type { MessageAttachment } from '../../store/appStore.ts';

async function callChatRpc(current: string, legacy: string, args: Record<string, unknown>, legacyArgs = args) {
  const result = await supabase.rpc(current, args);
  if (!result.error) return result;
  if (result.error.code !== 'PGRST202') throw result.error;

  console.warn(`${current} schema cache miss, falling back to ${legacy}:`, result.error.message || result.error);
  const fallback = await supabase.rpc(legacy, legacyArgs);
  if (fallback.error) throw fallback.error;
  return fallback;
}

export function sendChatMessageWithFallback(
  conversationId: number, text: string, options?: { replyToId?: number; attachments?: MessageAttachment[] }, clientRequestId?: string,
) {
  const args = {
    p_conversation_id: conversationId,
    p_text: text,
    p_parent_id: options?.replyToId ?? null,
    p_attachments: options?.attachments || [],
  };
  return callChatRpc('send_chat_message_v3', 'send_chat_message_v1', { ...args, p_client_request_id: clientRequestId || null }, args);
}

export async function getOrCreateDirectConversationWithFallback(targetUserUid: string) {
  const { data } = await callChatRpc('get_or_create_direct_conversation_v3', 'get_or_create_direct_conversation_v2', {
    p_target_user_id: targetUserUid,
  });
  return Number(data);
}

export async function editMyChatMessageWithFallback(messageId: number, text: string) {
  await callChatRpc('edit_my_chat_message_v3', 'edit_my_chat_message_v1', { p_message_id: messageId, p_text: text });
}

export async function deleteMyChatMessageWithFallback(messageId: number) {
  await callChatRpc('delete_my_chat_message_v3', 'delete_my_chat_message_v1', { p_message_id: messageId });
}

export async function setMyChatReactionWithFallback(messageId: number, emoji: string, active: boolean) {
  await callChatRpc('set_my_chat_reaction_v3', 'set_my_chat_reaction_v1', { p_message_id: messageId, p_emoji: emoji, p_active: active });
}
