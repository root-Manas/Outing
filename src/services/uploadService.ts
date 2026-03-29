/**
 * Upload Service (Prototype Stub)
 *
 * Simulates media upload with a 2-second delay.
 * Replace the innards with Firebase Storage / AWS S3 when ready.
 */

import { supabase } from './supabaseClient';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  try {
    const raw = await AsyncStorage.getItem(PENDING_UPLOADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const savePendingUploads = async (items: PendingUploadItem[]) => {
  try {
    await AsyncStorage.setItem(PENDING_UPLOADS_KEY, JSON.stringify(items));
  } catch {
    // Non-blocking
  }
};

export const enqueuePendingUpload = async (entry: {
  target: PendingUploadTarget;
  userId: string;
  uri: string;
  fileName?: string;
  mimeType?: string;
}) => {
  const items = await loadPendingUploads();
  items.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    target: entry.target,
    userId: entry.userId,
    uri: entry.uri,
    fileName: entry.fileName,
    mimeType: entry.mimeType,
    createdAt: Date.now(),
  });
  await savePendingUploads(items);
};

export const flushPendingUploads = async (handlers: {
  currentUserId?: string | null;
  onAvatarUploaded: (url: string) => Promise<void> | void;
}) => {
  if (pendingUploadFlushInFlight) {
    await pendingUploadFlushInFlight;
    return;
  }
  pendingUploadFlushInFlight = (async () => {
    const existing = await loadPendingUploads();
    if (existing.length === 0) return;

    const keep: PendingUploadItem[] = [];
    for (const item of existing) {
      if (handlers.currentUserId && item.userId !== handlers.currentUserId) {
        keep.push(item);
        continue;
      }
      const result = await uploadMedia(item.uri, undefined, 'avatars', {
        fileName: item.fileName,
        mimeType: item.mimeType,
      });
      if (result.success && result.url) {
        if (item.target === 'avatar') {
          await handlers.onAvatarUploaded(result.url);
        }
        continue;
      }
      // Keep retries for transient/service issues.
      keep.push(item);
    }
    await savePendingUploads(keep.slice(-50));
  })();

  try {
    await pendingUploadFlushInFlight;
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
      || result.status === 402
      || firstErrorText.toLowerCase().includes('402')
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
  try {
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
  }
}

/**
 * Cancels are a no-op in the stub. In production, abort the fetch controller.
 */
export function cancelUpload(): void {
  // no-op in prototype
}
