import { supabase } from './supabaseClient';
import { SUPABASE_ANON_KEY } from '@env';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';
import { getFreshAccessToken, refreshSessionSingleFlight } from './supabaseRequest';

export interface UploadResult {
  success: boolean;
  url: string;
  error?: string;
  debugError?: string;
  code?: 'UPLOAD_QUOTA_BLOCKED' | 'SESSION_EXPIRED' | 'UPLOAD_PREPARE_FAILED' | 'UPLOAD_NETWORK_FAILED' | 'UPLOAD_STATUS_FAILED' | 'UPLOAD_UNKNOWN';
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

type PendingUploadTarget = 'avatar';

interface PendingUploadItem {
  id: string;
  target: PendingUploadTarget;
  userId: string;
  uri: string;
  fileName?: string;
  mimeType?: string;
  createdAt: number;
  uploadedUrl?: string;
}

const PENDING_UPLOADS_KEY = '@outing.pending_uploads.v1';
let pendingUploadFlushInFlight: Promise<void> | null = null;

const loadPendingUploads = async (): Promise<PendingUploadItem[]> => {
  const raw = await AsyncStorage.getItem(PENDING_UPLOADS_KEY);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid pending upload queue');
  return parsed;
};

const savePendingUploads = (items: PendingUploadItem[]) =>
  AsyncStorage.setItem(PENDING_UPLOADS_KEY, JSON.stringify(items));

// Serialize short storage mutations while allowing uploads to run outside the queue.
let queueWrite: Promise<void> = Promise.resolve();
function mutateQueue(change: (items: PendingUploadItem[]) => PendingUploadItem[] | Promise<PendingUploadItem[]>) {
  const write = queueWrite.then(async () => savePendingUploads(await change(await loadPendingUploads())));
  queueWrite = write.catch(() => {});
  return write;
}

export const discardQueuedAvatar = (owner: string) =>
  mutateQueue(items => items.filter(item => item.userId !== owner || item.target !== 'avatar'));

const queueListeners = new Set<(owner: string) => void>();
export function onUploadQueued(listener: (owner: string) => void) {
  queueListeners.add(listener);
  return () => { queueListeners.delete(listener); };
}

export async function hasPendingUploads(owner: string) {
  await queueWrite;
  return (await loadPendingUploads()).some(item => item.userId === owner);
}

export const enqueuePendingUpload = async (entry: Omit<PendingUploadItem, 'id' | 'createdAt'>) => {
  const item = { ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now() };
  await mutateQueue(items => [...items.filter(prior => prior.userId !== item.userId || prior.target !== item.target), item]);
  queueListeners.forEach(listener => listener(entry.userId));
};

export const flushPendingUploads = async (handlers: {
  currentUserId: string;
  onAvatarUploaded: (url: string) => Promise<boolean>;
}) => {
  if (!handlers.currentUserId || pendingUploadFlushInFlight) return;
  pendingUploadFlushInFlight = (async () => {
    await queueWrite;
    const items = await loadPendingUploads();
    for (const item of items) {
      if (item.userId !== handlers.currentUserId) continue;
      let url = item.uploadedUrl;
      if (!url) {
        const result = await uploadMedia(item.uri, undefined, 'avatars', item);
        if (!result.success || !result.url) break;
        url = result.url;
        // Persist the successful transfer before the separate profile write. A retry
        // can now finish the write even when the original picker file has expired.
        await mutateQueue(current => current.map(candidate =>
          candidate.id === item.id ? { ...candidate, uploadedUrl: result.url } : candidate));
      }
      const uploadedUrl = url;
      await mutateQueue(async current => {
        if (!current.some(candidate => candidate.id === item.id)) return current;
        if (!await handlers.onAvatarUploaded(uploadedUrl)) return current;
        return current.filter(candidate => candidate.id !== item.id);
      });
    }
  })();

  try {
    await pendingUploadFlushInFlight;
  } catch {
    // Storage failures are retried on the next flush.
  } finally {
    pendingUploadFlushInFlight = null;
  }
};

async function createSignedUploadUrl(payload: { fileName: string; fileType: string; folder: string; preview?: boolean }) {
  let token = await getFreshAccessToken();
  if (!token) return { data: null as any, error: 'missing_auth_session', status: 401 };

  const callOnce = async (accessToken: string) => {
    const { data, error } = await supabase.functions.invoke('generate-upload-url', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: payload,
    });
    if (!error) return { ok: true, status: 200, body: data };

    const status = Number((error as any)?.context?.status || (error as any)?.status || 0);
    const message = String((error as any)?.message || 'functions_invoke_error');
    let body: any = null;
    try {
      const parsed = await (error as any)?.context?.json?.();
      body = parsed || null;
    } catch {
      body = null;
    }
    return { ok: false, status, body: body || { error: message } };
  };

  let result = await callOnce(token);
  const firstErrorText = String(result.body?.message || result.body?.error || `http_${result.status || 0}`);
  const needsRetry =
    !result.ok && (
      firstErrorText.toLowerCase().includes('invalid jwt')
      || firstErrorText.toLowerCase().includes('401')
      || firstErrorText.toLowerCase().includes('unauthorized')
      || result.status === 401
    );

  if (needsRetry) {
    const refreshed = await refreshSessionSingleFlight();
    if (refreshed) {
      const nextToken = await getFreshAccessToken();
      if (nextToken) {
        token = nextToken;
      }
      result = await callOnce(token);
    }
  }

  if (!result.ok) {
    const errorText = String(result.body?.message || result.body?.error || `http_${result.status || 0}`);
    const diagnostic = `status=${result.status || 0}; body=${JSON.stringify(result.body || {})}`;
    console.warn('[upload] signed-url failed', diagnostic);
    return { data: null, error: `${errorText} (${diagnostic})`, status: result.status || 0 };
  }

  return { data: result.body, error: null, status: 200 };
}

interface FileUploadRequest {
  url: string;
  uri: string;
  contentType: string;
  method?: 'PUT' | 'POST';
  headers?: Record<string, string>;
  onProgress?: (progress: UploadProgress) => void;
}

// React Native's networking layer accepts {uri} as a binary request body on both
// platforms. Android streams directly from the file/content provider.
export async function uploadFileRequest({ url, uri, contentType, method = 'PUT', headers, onProgress }: FileUploadRequest): Promise<void> {
  const localUri = uri.startsWith('/') ? `file://${uri}` : uri;
  let blob: (Blob & { close?: () => void }) | undefined;
  try {
    if (!/^(file|content):\/\//i.test(localUri)) {
      // Keep compatibility with data/blob and other picker URI representations.
      blob = await (await fetch(localUri)).blob();
    }
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      xhr.setRequestHeader('Content-Type', contentType);
      for (const [name, value] of Object.entries(headers ?? {})) xhr.setRequestHeader(name, value);
      if (onProgress) xhr.upload.onprogress = event => {
        if (event.lengthComputable && event.total > 0) {
          onProgress({ loaded: event.loaded, total: event.total, percent: Math.round(event.loaded / event.total * 100) });
        }
      };
      xhr.onload = () => xhr.status >= 200 && xhr.status < 300
        ? resolve() : reject(new Error(`upload_status_${xhr.status}`));
      xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(new Error('upload_network_error'));
      // DOM typings omit React Native's native file URI body.
      xhr.send(blob ?? { uri: localUri } as unknown as Parameters<XMLHttpRequest['send']>[0]);
    });
  } finally {
    blob?.close?.();
  }
}

/**
 * Uploads media using the Supabase generate-upload-url Edge Function.
 * Returns the public CDN URL after a successful PUT to Cloudflare R2.
 */
export async function uploadMedia(
  uri: string,
  onProgress?: (progress: UploadProgress) => void,
  folder: string = 'posts',
  fileMeta?: { fileName?: string; mimeType?: string; userId?: string; feedPreview?: boolean }
): Promise<UploadResult> {
  let preparedAvatar: string | undefined;
  let previewUri: string | undefined;
  try {
    const isAvatar = folder === 'avatars';
    const fileName = isAvatar ? 'avatar.jpg' : fileMeta?.fileName || uri.split('/').pop() || `media-${Date.now()}.jpg`;
    const inferredFileType = fileName.toLowerCase().endsWith('.mp4') || fileName.toLowerCase().endsWith('.mov')
      ? 'video/mp4'
      : 'image/jpeg';
    const fileType = isAvatar ? 'image/jpeg' : fileMeta?.mimeType || inferredFileType;

    if (folder === 'posts' && fileMeta?.feedPreview && fileMeta.userId) {
      try {
        previewUri = await NativeModules.OutingPostMedia.preview(uri, fileType === 'video/mp4' ? 'video' : 'image');
      } catch {
        // Some platform codecs cannot extract a poster. Keep the original playable.
      }
    }
    const { data, error, status } = await createSignedUploadUrl({ fileName, fileType, folder, ...(previewUri ? { preview: true } : {}) });

    if (error || !data) {
      const raw = error || 'Failed to generate upload URL';
      const lower = String(raw).toLowerCase();
      if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('auth')) {
        return { success: false, url: '', error: 'Your session expired. Please sign in again.', debugError: raw, code: 'SESSION_EXPIRED' };
      }
      if (status === 402 || lower.includes('402') || lower.includes('payment required') || lower.includes('quota')) {
        return {
          success: false,
          url: '',
          error: 'Uploads are temporarily blocked by backend billing/quota limits. Please check Supabase Edge Function usage/billing.',
          debugError: raw,
          code: 'UPLOAD_QUOTA_BLOCKED',
        };
      }
      return { success: false, url: '', error: 'We could not prepare your upload right now. Please try again.', debugError: raw, code: 'UPLOAD_PREPARE_FAILED' };
    }

    const { signedUrl, publicUrl, key } = data;
    if (typeof signedUrl !== 'string' || !signedUrl || typeof publicUrl !== 'string' || !publicUrl) {
      return { success: false, url: '', error: 'Could not prepare the upload.', code: 'UPLOAD_PREPARE_FAILED' };
    }
    if (fileMeta?.userId && (typeof key !== 'string' || !key.startsWith(`${folder}/${fileMeta.userId}/`))) {
      return { success: false, url: '', error: 'Your account changed. Please try again.', code: 'SESSION_EXPIRED' };
    }
    if (isAvatar) {
      const prepared: string = await NativeModules.OutingPostMedia.prepare(uri, 'image', 'Original');
      preparedAvatar = prepared;
      uri = prepared;
    }
    if (previewUri && data.previewSignedUrl) {
      await uploadFileRequest({ url: data.previewSignedUrl, uri: previewUri, contentType: 'image/jpeg' });
    }
    await uploadFileRequest({ url: signedUrl, uri, contentType: fileType, onProgress });
    return { success: true, url: publicUrl };
  } catch (error: any) {
    const raw = String(error?.message || 'unknown_upload_error');
    if (raw.includes('Network request failed') || raw.includes('upload_network_error')) {
      return { success: false, url: '', error: 'Upload failed due to a network issue. Please try again.', debugError: raw, code: 'UPLOAD_NETWORK_FAILED' };
    }
    if (raw.includes('upload_status_')) {
      return { success: false, url: '', error: 'Upload could not be completed. Please retry in a moment.', debugError: raw, code: 'UPLOAD_STATUS_FAILED' };
    }
    return { success: false, url: '', error: 'We could not upload your media right now. Please try again.', debugError: raw, code: 'UPLOAD_UNKNOWN' };
  } finally {
    if (preparedAvatar) NativeModules.OutingPostMedia.discard(preparedAvatar);
    if (previewUri) NativeModules.OutingPostMedia.discard(previewUri);
  }
}
