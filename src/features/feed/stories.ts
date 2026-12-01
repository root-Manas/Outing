import { useCallback, useEffect, useState } from 'react';
import type { Asset } from 'react-native-image-picker';
import { NativeModules } from 'react-native';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';
import { getFreshAccessToken } from '../../lib/supabaseRequest.ts';
import { supabase } from '../../lib/supabaseClient.ts';
import { uploadFileRequest } from '../media/uploadService.ts';
import {
  photoFilterMatrix,
  type CropRegion,
  type PostPhotoFilter,
} from '../media/postMedia.ts';

export type Story = {
  id: string;
  author_id: string;
  author_name: string;
  avatar_url: string | null;
  kind: 'photo' | 'video';
  published_at: string;
  expires_at: string;
  area: string | null;
  duration_seconds: number | null;
};

export function validateStoryAsset(asset: Asset) {
  if (
    !asset.uri ||
    !asset.type ||
    !['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'].includes(
      asset.type,
    )
  ) {
    throw new Error('Choose a JPEG, PNG, MP4 or MOV.');
  }
  const video = asset.type.startsWith('video/');
  const limit = video ? 45 : 8;
  if ((asset.fileSize ?? 0) > limit * 1024 * 1024)
    throw new Error(`Choose a file up to ${limit} MB.`);
  if (
    video &&
    asset.duration != null &&
    (!Number.isFinite(asset.duration) ||
      asset.duration <= 0 ||
      asset.duration > 120)
  ) {
    throw new Error('Choose a video up to 2 minutes.');
  }
}

async function invoke<T>(
  action: string,
  id?: string,
  area?: string,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke('story-media', {
    body: { action, id, area },
  });
  if (error) {
    const response = error.context;
    const message = await response?.json?.().catch(() => undefined);
    throw new Error(message?.error || 'Story unavailable. Try again.');
  }
  return data as T;
}

export type StoryViewer = {
  viewer_id: string;
  viewer_name: string;
  avatar_url: string | null;
  viewed_at: string;
};

export type StoryPhotoEdit = {
  filter?: PostPhotoFilter;
  crop?: CropRegion;
};

export const listStories = () => invoke<{ stories: Story[] }>('list');
export const viewStory = (id: string) => invoke<{ url: string }>('view', id);
export const deleteStory = (id: string) => invoke('delete', id);

export async function listStoryViewers(
  id: string,
): Promise<{ viewers: StoryViewer[] }> {
  const res = await invoke<{ viewers?: StoryViewer[] }>('viewers', id);
  return { viewers: Array.isArray(res?.viewers) ? res.viewers : [] };
}

export function useStoryViewers(storyId: string | undefined, enabled: boolean) {
  const [viewers, setViewers] = useState<StoryViewer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!enabled || !storyId) {
      setViewers([]);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { viewers: list } = await listStoryViewers(storyId);
      setViewers(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load viewers.');
    } finally {
      setLoading(false);
    }
  }, [enabled, storyId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { viewers, count: viewers.length, loading, error, reload };
}

export async function publishStory(
  owner: string,
  asset: Asset,
  area?: string,
  onProgress?: (percent: number) => void,
  edit?: StoryPhotoEdit,
) {
  validateStoryAsset(asset);
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Sign in to post a story.');
  const { data: id, error } = await supabase.rpc('reserve_story_v1');
  if (error || !id) throw new Error('Could not start the upload. Try again.');
  let exported: string | undefined;
  try {
    const video = asset.type!.startsWith('video/');
    const hasCustomEdit =
      !video &&
      edit &&
      ((edit.filter && edit.filter !== 'Original') ||
        (edit.crop &&
          (edit.crop.x !== 0 ||
            edit.crop.y !== 0 ||
            edit.crop.width !== 1 ||
            edit.crop.height !== 1)));
    const uri: string = hasCustomEdit
      ? await NativeModules.OutingPostMedia.edit(
          asset.uri,
          photoFilterMatrix(edit.filter ?? 'Original'),
          edit.crop?.x ?? 0,
          edit.crop?.y ?? 0,
          edit.crop?.width ?? 1,
          edit.crop?.height ?? 1,
          false,
        )
      : await NativeModules.OutingPostMedia.prepare(
          asset.uri,
          video ? 'video' : 'image',
          'Original',
        );
    exported = uri;
    await uploadFileRequest({
      url: `${SUPABASE_URL}/storage/v1/object/story-media/${owner}/${id}`,
      uri,
      method: 'POST',
      contentType: video ? 'video/mp4' : 'image/jpeg',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
        'Cache-Control': 'no-store',
      },
      onProgress: p => onProgress?.(p.percent),
    });
    await invoke('publish', id, area);
  } catch (failure) {
    try {
      const { data: visible } = await supabase.rpc('get_stories_v1', {
        p_id: id,
      });
      if (
        visible?.some(
          (story: Story) => story.id === id && story.author_id === owner,
        )
      )
        return;
    } catch {}
    await invoke('discard', id).catch(() => {});
    throw failure;
  } finally {
    if (exported) NativeModules.OutingPostMedia.discard(exported);
  }
}
