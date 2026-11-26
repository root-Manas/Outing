import type { Asset } from 'react-native-image-picker';
import type { MessageAttachment } from '../store/appStore';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';
import { getFreshAccessToken } from './supabaseRequest';
import { uploadFileRequest } from './uploadService';
import { supabase } from './supabaseClient';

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
  if (!asset.uri || (asset.type !== 'image/jpeg' && asset.type !== 'image/png')) {
    throw new Error('Choose a JPEG or PNG photo.');
  }
  if ((asset.fileSize ?? 0) > maxBytes) throw new Error('Choose a photo smaller than 8 MB.');
}

export async function uploadChatPhoto(conversationId: number, asset: Asset): Promise<MessageAttachment> {
  validatePhoto(asset);
  const id = Date.now() * 1024 + Math.floor(Math.random() * 1024);
  const name = asset.fileName || (asset.type === 'image/png' ? 'photo.png' : 'photo.jpg');
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Sign in to send a photo.');
  try {
    await uploadFileRequest({
      method: 'POST',
      url: `${SUPABASE_URL}/storage/v1/object/${bucket}/${conversationId}/${id}`,
      uri: asset.uri!,
      contentType: asset.type!,
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Cache-Control': 'no-store' },
    });
  } catch {
    throw new Error('Could not upload the photo. Your draft is still here.');
  }
  return { id, type: 'image', name };
}

export async function discardChatPhoto(conversationId: number, attachmentId: number) {
  await supabase.storage.from(bucket).remove([`${conversationId}/${attachmentId}`]);
}

export async function readChatPhoto(conversationId: number, attachmentId: number): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).download(`${conversationId}/${attachmentId}`);
  if (error || !data) throw new Error('This photo is unavailable.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not open the photo.'));
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not open the photo.'));
    reader.readAsDataURL(data);
  });
}
