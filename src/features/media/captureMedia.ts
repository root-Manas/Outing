import { launchCamera, launchImageLibrary, type ImageLibraryOptions } from 'react-native-image-picker';
import { requestCameraPermissionOS } from '../permissions/permissionService.ts';

export type MediaSource = 'library' | 'photo' | 'video';

export async function pickComposerMedia(source: MediaSource, libraryOptions: Partial<ImageLibraryOptions> = {}) {
  if (source === 'library') {
    return launchImageLibrary({ ...libraryOptions, mediaType: 'mixed', selectionLimit: 1, assetRepresentationMode: 'compatible' });
  }
  if (await requestCameraPermissionOS() !== 'granted') {
    throw new Error('Allow camera access in Settings, or choose from your library.');
  }
  const result = await launchCamera({
    mediaType: source, cameraType: 'back', saveToPhotos: false,
    durationLimit: 120, videoQuality: 'medium', formatAsMp4: true,
    maxWidth: 1600, maxHeight: 1600, quality: 0.8,
  });
  if (result.errorCode === 'camera_unavailable') throw new Error('This device has no available camera.');
  if (result.errorCode === 'permission') throw new Error('Allow camera access in Settings to capture media.');
  if (result.errorCode) throw new Error('Could not open the camera. Try choosing from your library.');
  return result;
}
