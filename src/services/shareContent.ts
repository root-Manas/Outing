import { Alert, Platform, Share } from 'react-native';
import { makeShareUrl, type ShareKind } from './shareTarget';
import { optedInRecommendationOwner, recordRecommendationShare } from './recommendationPreferences';

export async function shareContent(kind: ShareKind, id?: string | number, caption?: string) {
  try {
    const url = makeShareUrl(kind, id);
    const title = caption?.trim() || (kind === 'invite' ? 'Join me on Outing' : `Open this ${kind} on Outing`);
    const owner = (kind === 'outing' || kind === 'post') ? optedInRecommendationOwner() : undefined;
    const result = await Share.share(Platform.OS === 'ios' ? { title, message: title, url } : { title, message: `${title}\n${url}` });
    if (owner && (kind === 'post' || kind === 'outing') && Number.isSafeInteger(Number(id)) && result.action === Share.sharedAction) {
      // Android reports that its chooser opened, even when the user dismissed it.
      const platform = Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : 'other';
      void recordRecommendationShare(owner, kind, Number(id), platform).catch(() => {});
    }
  } catch (error) {
    Alert.alert('Could not share', error instanceof Error ? error.message : 'Please try again.');
  }
}
