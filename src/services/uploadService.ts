/**
 * Upload Service (Prototype Stub)
 *
 * Simulates media upload with a 2-second delay.
 * Replace the innards with Firebase Storage / AWS S3 when ready.
 */

import { supabase } from './supabaseClient';

export interface UploadResult {
  success: boolean;
  url: string;
  error?: string;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

/**
 * Uploads media using the Supabase generate-upload-url Edge Function.
 * Returns the public CDN URL after a successful PUT to Cloudflare R2.
 */
export async function uploadMedia(
  uri: string,
  onProgress?: (progress: UploadProgress) => void,
  folder: string = 'posts'
): Promise<UploadResult> {
  try {
    const fileName = uri.split('/').pop() || `media-${Date.now()}`;
    const fileType = fileName.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';

    // 1. Get pre-signed URL from Edge Function
    const { data, error } = await supabase.functions.invoke('generate-upload-url', {
      body: { fileName, fileType, folder },
    });

    if (error || !data) throw new Error(error?.message || 'Failed to generate upload URL');

    const { signedUrl, publicUrl } = data;

    // 2. Upload directly to R2
    const response = await fetch(uri);
    const blob = await response.blob();

    const xhr = new XMLHttpRequest();
    return new Promise((resolve, reject) => {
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
        if (xhr.status === 200) {
          resolve({ success: true, url: publicUrl });
        } else {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(blob);
    });
  } catch (error: any) {
    return { success: false, url: '', error: error.message };
  }
}

/**
 * Cancels are a no-op in the stub. In production, abort the fetch controller.
 */
export function cancelUpload(): void {
  // no-op in prototype
}
