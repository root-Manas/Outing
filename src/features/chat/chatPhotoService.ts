import type { Asset } from 'react-native-image-picker';
import type { MessageAttachment } from '../../store/appStore.ts';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';
import { getFreshAccessToken } from '../../lib/supabaseRequest.ts';
import { uploadFileRequest } from '../media/uploadService.ts';
import { supabase } from '../../lib/supabaseClient.ts';

const bucket = 'chat-photos';
const maxBytes = 8 * 1024 * 1024;

export async function resolvePhotoConversation(conversationId?: number, targetUid?: string) {
  if (conversationId && Number.isSafeInteger(conversationId) && conversationId > 0) return conversationId;
  if (!targetUid) throw new Error('Open a synced conversation to send a photo.');
  const { data, error } = await supabase.rpc('get_or_create_direct_conversation_v3', { p_target_user_id: targetUid });
  const id = Number(data);
  if (error || !Number.isSafeInteger(id) || id <= 0) throw new Error('Could not open this conversation.');
  return id;
}

export function validatePhoto(asset: Asset) {
  if (!asset.uri || asset.type !== 'image/jpeg') {
    throw new Error('Choose a JPEG photo.');
  }
  if ((asset.fileSize ?? 0) > maxBytes) throw new Error('Choose a photo smaller than 8 MB.');
}

export async function uploadChatPhoto(conversationId: number, asset: Asset): Promise<MessageAttachment> {
  validatePhoto(asset);
  const id = Date.now() * 1024 + Math.floor(Math.random() * 1024);
  const name = asset.fileName || 'photo.jpg';
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Sign in to send a photo.');
  try {
    await uploadFileRequest({
      method: 'POST',
      url: `${SUPABASE_URL}/functions/v1/chat-media?kind=photo&conversation=${conversationId}&id=${id}`,
      uri: asset.uri!,
      contentType: asset.type!,
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'upload_status_422') throw new Error('This image could not be validated. Choose another photo.');
    throw new Error('Could not upload the photo. Your draft is still here.');
  }
  return { id, type: 'image', name };
}

export async function discardChatPhoto(conversationId: number, attachmentId: number) {
  await supabase.storage.from(bucket).remove([`${conversationId}/${attachmentId}`]);
}

export async function chatPhotoSource(conversationId: number, attachmentId: number, viewer: string) {
  const token = await getFreshAccessToken();
  if (!viewer || !token) throw new Error('Sign in to view the photo.');
  return {
    uri: `${SUPABASE_URL}/functions/v1/chat-media?kind=photo&conversation=${conversationId}&id=${attachmentId}&viewer=${encodeURIComponent(viewer)}`,
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
    cache: 'reload' as const,
  };
}
