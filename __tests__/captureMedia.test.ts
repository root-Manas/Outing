import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { requestCameraPermissionOS } from '../src/features/permissions/permissionService.ts';
import { pickComposerMedia } from '../src/features/media/captureMedia.ts';

jest.mock('react-native-image-picker', () => ({launchCamera: jest.fn(), launchImageLibrary: jest.fn()}));
jest.mock('../src/features/permissions/permissionService.ts', () => ({requestCameraPermissionOS: jest.fn()}));

beforeEach(() => jest.clearAllMocks());

test('denied camera access never launches capture', async () => {
  (requestCameraPermissionOS as jest.Mock).mockResolvedValue('blocked');
  await expect(pickComposerMedia('photo')).rejects.toThrow('choose from your library');
  expect(launchCamera).not.toHaveBeenCalled();
});

test.each(['photo','video'] as const)('captures a %s into app cache and preserves cancellation', async kind => {
  (requestCameraPermissionOS as jest.Mock).mockResolvedValue('granted');
  (launchCamera as jest.Mock).mockResolvedValue({didCancel:true});
  await expect(pickComposerMedia(kind)).resolves.toEqual({didCancel:true});
  expect(launchCamera).toHaveBeenCalledWith(expect.objectContaining({mediaType:kind,saveToPhotos:false,durationLimit:120}));
});

test('library selection preserves composer-specific formatting and needs no camera permission', async () => {
  (launchImageLibrary as jest.Mock).mockResolvedValue({didCancel:true});
  await expect(pickComposerMedia('library',{formatAsMp4:true, maxWidth:1600})).resolves.toEqual({didCancel:true});
  expect(requestCameraPermissionOS).not.toHaveBeenCalled();
  expect(launchImageLibrary).toHaveBeenCalledWith({
    mediaType:'mixed', selectionLimit:1, assetRepresentationMode:'compatible', formatAsMp4:true, maxWidth:1600,
  });
});
