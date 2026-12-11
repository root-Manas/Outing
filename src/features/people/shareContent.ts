import { Platform, Share } from 'react-native';
import { showAppAlert } from '../../components/AppDialog.tsx';
import { makeShareUrl, type ShareKind } from './shareTarget.ts';
import { optedInRecommendationOwner, recordRecommendationShare } from '../outings/recommendationPreferences.ts';

export async function shareContent(kind: ShareKind, id?: string | number, caption?: string) {
  try {
    const url = makeShareUrl(kind, id);
    const title = caption?.trim() || (kind === 'invite' ? 'Join me on Outing' : `Open this ${kind} on Outing`);
    const owner = (kind === 'outing' || kind === 'post') ? optedInRecommendationOwner() : undefined;
    const result = await Share.share(Platform.OS === 'ios' ? { title, message: title, url } : { title, message: `${title}\n${url}` });
    if (owner && (kind === 'post' || kind === 'outing') && Number.isSafeInteger(Number(id)) && result.action === Share.sharedAction) {
      const platform = Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : 'other';
      void recordRecommendationShare(owner, kind, Number(id), platform).catch(() => {});
    }
  } catch (error) {
    showAppAlert('Could not share', error instanceof Error ? error.message : 'Please try again.');
  }
}
