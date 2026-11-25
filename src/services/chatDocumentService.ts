import { NativeModules } from 'react-native';
import type { MessageAttachment } from '../store/appStore';
import { supabase } from './supabaseClient';

export type ChatDocument = { name: string; base64: string };
const bucket = 'chat-documents';
const maxBytes = 8 * 1024 * 1024;

function picker(): {
  pick(): Promise<ChatDocument | null>;
  save(name: string, encoded: string): Promise<boolean | null>;
} {
  if (!NativeModules.OutingChatDocuments) throw new Error('Document sharing requires an updated app build.');
  return NativeModules.OutingChatDocuments;
}

function fileName(name: string) {
  const last = name.split(/[/\\]/).pop()?.trim().slice(0, 180);
  return last && last !== '.' && last !== '..' ? last : 'document';
}

export async function pickChatDocument(): Promise<ChatDocument | null> {
  const document = await picker().pick();
  return document ? { name: fileName(document.name), base64: document.base64 } : null;
}

function decodeDocument(encoded: string): ArrayBuffer {
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  const size = (encoded.length / 4) * 3 - padding;
  if (encoded.length % 4 || size > maxBytes) throw new Error('Choose a document up to 8 MB.');
  const bytes = new Uint8Array(size);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let bits = 0;
  let bitCount = 0;
  let written = 0;
  for (let i = 0; i < encoded.length - padding; i++) {
    const value = alphabet.indexOf(encoded[i]);
    if (value < 0) throw new Error('Could not read this document.');
    bits = (bits << 6) | value;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      bytes[written++] = (bits >> bitCount) & 255;
    }
  }
  return bytes.buffer;
}

export async function uploadChatDocument(conversationId: number, document: ChatDocument): Promise<MessageAttachment> {
  const bytes = decodeDocument(document.base64);
  const id = Date.now() * 1024 + Math.floor(Math.random() * 1024);
  const { error } = await supabase.storage.from(bucket).upload(`${conversationId}/${id}`, bytes, {
    contentType: 'application/octet-stream', upsert: false, cacheControl: '0',
  });
  if (error) throw new Error('Could not upload the document. Your draft is still here.');
  return { id, type: 'file', name: fileName(document.name) };
}

export async function discardChatDocument(conversationId: number, attachmentId: number) {
  await supabase.storage.from(bucket).remove([`${conversationId}/${attachmentId}`]);
}

export async function saveChatDocument(conversationId: number, attachment: MessageAttachment, stillOpen: () => boolean) {
  const { data, error } = await supabase.storage.from(bucket).download(`${conversationId}/${attachment.id}`);
  if (error || !data) throw new Error('This document is unavailable.');
  const encoded = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read this document.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const separator = result.indexOf(';base64,');
      if (separator < 0) reject(new Error('Could not read this document.'));
      else resolve(result.slice(separator + 8));
    };
    reader.readAsDataURL(data);
  });
  if (stillOpen()) await picker().save(fileName(attachment.name), encoded);
}
