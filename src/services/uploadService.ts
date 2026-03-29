/**
 * Upload Service (Prototype Stub)
 *
 * Simulates media upload with a 2-second delay.
 * Replace the innards with Firebase Storage / AWS S3 when ready.
 */

import { supabase } from './supabaseClient';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';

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

const SESSION_EXPIRY_BUFFER_MS = 2 * 60 * 1000;

async function getFreshAccessToken(): Promise<string | null> {
  const auth = supabase.auth as any;
  const { data: sessionData } = await auth.getSession();
  let session = sessionData?.session ?? null;
  if (!session) return null;

  const expiresAtMs = typeof session.expires_at === 'number' ? session.expires_at * 1000 : 0;
  if (!expiresAtMs || (expiresAtMs - Date.now()) <= SESSION_EXPIRY_BUFFER_MS) {
    const { data: refreshData, error: refreshError } = await auth.refreshSession();
    if (!refreshError && refreshData?.session?.access_token) {
      session = refreshData.session;
    }
  }

  return session?.access_token ?? null;
}

async function createSignedUploadUrl(payload: { fileName: string; fileType: string; folder: string }) {
  let token = await getFreshAccessToken();
  if (!token) return { data: null as any, error: 'missing_auth_session', status: 401 };

  const callOnce = async (accessToken: string) => {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/generate-upload-url`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    let body: any = null;
    try { body = await response.json(); } catch { body = null; }
    return { ok: response.ok, status: response.status, body };
  };

  let result = await callOnce(token);
  const firstErrorText = String(result.body?.message || result.body?.error || `http_${result.status}`);
  const needsRetry =
    !result.ok && (
      firstErrorText.toLowerCase().includes('invalid jwt')
      || firstErrorText.toLowerCase().includes('401')
      || firstErrorText.toLowerCase().includes('unauthorized')
      || result.status === 402
      || firstErrorText.toLowerCase().includes('402')
    );

  if (needsRetry) {
    const auth = supabase.auth as any;
    const { data: refreshData, error: refreshError } = await auth.refreshSession();
    if (!refreshError && refreshData?.session?.access_token) {
      token = refreshData.session.access_token as string;
      result = await callOnce(token);
    }
  }

  if (!result.ok) {
    const errorText = String(result.body?.message || result.body?.error || `http_${result.status}`);
    const diagnostic = `status=${result.status}; body=${JSON.stringify(result.body || {})}`;
    console.warn('[upload] signed-url failed', diagnostic);
    return { data: null, error: `${errorText} (${diagnostic})`, status: result.status };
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
