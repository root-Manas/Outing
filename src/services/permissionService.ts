import { Alert, Linking, PermissionsAndroid, Platform } from 'react-native';

const isAndroid = Platform.OS === 'android';

function showPrePrompt(title: string, message: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Continue', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

function showSettingsPrompt(title: string, message: string): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve() },
        {
          text: 'Open Settings',
          onPress: async () => {
            try { await Linking.openSettings(); } catch {}
            resolve();
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve() },
    );
  });
}

export async function ensureLocationPermissionAndroid(): Promise<boolean> {
  if (!isAndroid) return true;

  const proceed = await showPrePrompt(
    'Enable Location Access',
    'Outing uses your location to personalize nearby groups, activities, and events.',
  );
  if (!proceed) return false;

  const permission = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  const status = await PermissionsAndroid.request(permission, {
    title: 'Allow location access',
    message: 'Outing needs access to your location to improve discovery.',
    buttonPositive: 'Allow',
    buttonNegative: 'Deny',
  });

  if (status === PermissionsAndroid.RESULTS.GRANTED) return true;

  if (status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    await showSettingsPrompt(
      'Location Access Disabled',
      'Location access is turned off for Outing. Enable it in Settings to use location-based discovery.',
    );
  }
  return false;
}

export async function ensureMediaPermissionAndroid(): Promise<boolean> {
  if (!isAndroid) return true;

  const proceed = await showPrePrompt(
    'Enable Media Access',
    'Outing needs media access so you can upload photos and videos.',
  );
  if (!proceed) return false;

  if (Number(Platform.Version) < 33) {
    const status = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
      {
        title: 'Allow media access',
        message: 'Outing needs access to your media library.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      },
    );
    if (status === PermissionsAndroid.RESULTS.GRANTED) return true;
    if (status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      await showSettingsPrompt(
        'Media Access Disabled',
        'Media access is turned off for Outing. Enable it in Settings to add photos and videos.',
      );
    }
    return false;
  }

  const result = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES,
    PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
  ]);

  const imageStatus = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES];
  const videoStatus = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO];
  const imageGranted = imageStatus === PermissionsAndroid.RESULTS.GRANTED;
  const videoGranted = videoStatus === PermissionsAndroid.RESULTS.GRANTED;

  if (imageGranted || videoGranted) return true;

  if (
    imageStatus === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
    || videoStatus === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
  ) {
    await showSettingsPrompt(
      'Media Access Disabled',
      'Media access is turned off for Outing. Enable it in Settings to add photos and videos.',
    );
  }
  return false;
}

