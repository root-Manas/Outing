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

export const enqueuePendingUpload = async (entry: Omit<PendingUploadItem, 'id' | 'createdAt'>) => {
  const item = { ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now() };
  await mutateQueue(items => [...items.filter(prior => prior.userId !== item.userId || prior.target !== item.target), item]);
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
      const result = await uploadMedia(item.uri, undefined, 'avatars', item);
      // Retain failed items and preserve order so older photos cannot overwrite later ones.
      if (!result.success || !result.url) break;
      await mutateQueue(async current => {
        if (!current.some(candidate => candidate.id === item.id)) return current;
        if (!await handlers.onAvatarUploaded(result.url)) return current;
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

async function createSignedUploadUrl(payload: { fileName: string; fileType: string; folder: string }) {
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

/**
 * Uploads media using the Supabase generate-upload-url Edge Function.
 * Returns the public CDN URL after a successful PUT to Cloudflare R2.
 */
export async function uploadMedia(
  uri: string,
  onProgress?: (progress: UploadProgress) => void,
  folder: string = 'posts',
  fileMeta?: { fileName?: string; mimeType?: string }
): Promise<UploadResult> {
  let preparedAvatar: string | undefined;
  try {
    if (folder === 'avatars') {
      const prepared: string = await NativeModules.OutingPostMedia.prepare(uri, 'image', 'Original');
      preparedAvatar = prepared;
      uri = prepared;
      fileMeta = { fileName: 'avatar.jpg', mimeType: 'image/jpeg' };
    }
    const fileName = fileMeta?.fileName || uri.split('/').pop() || `media-${Date.now()}.jpg`;
    const inferredFileType = fileName.toLowerCase().endsWith('.mp4') || fileName.toLowerCase().endsWith('.mov')
      ? 'video/mp4'
      : 'image/jpeg';
    const fileType = fileMeta?.mimeType || inferredFileType;

    // 1. Get pre-signed URL from Edge Function
    const { data, error, status } = await createSignedUploadUrl({ fileName, fileType, folder });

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

    const { signedUrl, publicUrl } = data;

    const uploadViaXhr = (payload: any, attempt: string) =>
      new Promise<UploadResult>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', signedUrl);
        xhr.setRequestHeader('Content-Type', fileType);

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const loaded = event.loaded;
            const total = event.total;
            onProgress?.({ loaded, total, percent: Math.round((loaded / total) * 100) });
          }
        };

        xhr.onload = () => {
          if (xhr.status === 200 || xhr.status === 201 || xhr.status === 204) {
            resolve({ success: true, url: publicUrl });
          } else {
            reject(new Error(`r2_upload_status_${xhr.status}_${attempt}`));
          }
        };
        xhr.onerror = () => reject(new Error(`r2_upload_network_error_${attempt}`));
        xhr.send(payload);
      });

    // The native networking layer streams a file URI without materializing
    // a second copy of a large video in the JS blob store.
    if (fileType.startsWith('video/') && uri.startsWith('file://')) {
      return await uploadViaXhr({ uri, type: fileType, name: fileName }, 'file');
    }
    let blob: Blob | null = null;
    try {
      const response = await fetch(uri);
      blob = await response.blob();
    } catch {
      blob = null;
    }

    if (blob) {
      try {
        return await uploadViaXhr(blob, 'blob');
      } catch {
        // Fallback to file URI payload below for Android/content URI compatibility.
      }
    }

    return await uploadViaXhr(
      {
        uri,
        type: fileType,
        name: fileName,
      } as any,
      'file',
    );
  } catch (error: any) {
    const raw = String(error?.message || 'unknown_upload_error');
    if (raw.includes('Network request failed') || raw.includes('r2_upload_network_error')) {
      return { success: false, url: '', error: 'Upload failed due to a network issue. Please try again.', debugError: raw, code: 'UPLOAD_NETWORK_FAILED' };
    }
    if (raw.includes('r2_upload_status_')) {
      return { success: false, url: '', error: 'Upload could not be completed. Please retry in a moment.', debugError: raw, code: 'UPLOAD_STATUS_FAILED' };
    }
    return { success: false, url: '', error: 'We could not upload your media right now. Please try again.', debugError: raw, code: 'UPLOAD_UNKNOWN' };
  } finally {
    if (preparedAvatar) NativeModules.OutingPostMedia.discard(preparedAvatar);
  }
}
