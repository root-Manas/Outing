import { Alert, Platform, Share } from 'react-native';
import { makeShareUrl, type ShareKind } from './shareTarget';

export async function shareContent(kind: ShareKind, id?: string | number, caption?: string) {
  try {
    const url = makeShareUrl(kind, id);
    const title = caption?.trim() || (kind === 'invite' ? 'Join me on Outing' : `Open this ${kind} on Outing`);
    await Share.share(Platform.OS === 'ios' ? { title, message: title, url } : { title, message: `${title}\n${url}` });
  } catch (error) {
    Alert.alert('Could not share', error instanceof Error ? error.message : 'Please try again.');
  }
}
