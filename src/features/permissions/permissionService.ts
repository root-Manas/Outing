import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

const isAndroid = Platform?.OS === 'android';
const sdkVersion = Number(Platform?.Version ?? 0);

export type PermissionCheckResult = 'granted' | 'denied' | 'blocked';

export async function checkLocationPermissionSilent(): Promise<PermissionCheckResult> {
  if (Platform.OS === 'ios') return NativeModules.OutingVenueSearch.locationPermissionStatus();
  if (!isAndroid) return 'denied';
  const approximate = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION);
  return approximate ? 'granted' : 'denied';
}

function mapResult(status: string): PermissionCheckResult {
  if (status === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
  if (status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
  return 'denied';
}

export async function requestLocationPermissionOS(): Promise<PermissionCheckResult> {
  if (Platform.OS === 'ios') {
    const current = await checkLocationPermissionSilent();
    if (current !== 'denied') return current;
    const { default: geolocation } = require('@react-native-community/geolocation') as typeof import('@react-native-community/geolocation');
    geolocation.setRNConfiguration({ skipPermissionRequests: false, authorizationLevel: 'whenInUse', enableBackgroundLocationUpdates: false });
    return new Promise(resolve => geolocation.requestAuthorization(() => resolve('granted'), () => resolve('blocked')));
  }
  if (!isAndroid) return 'denied';
  const { ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS;
  const statuses = await PermissionsAndroid.requestMultiple([ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION]);
  return mapResult(statuses[ACCESS_COARSE_LOCATION]);
}

export async function requestCameraPermissionOS(): Promise<PermissionCheckResult> {
  if (Platform.OS === 'ios') return NativeModules.OutingPostMedia.requestCameraAccess();
  if (!isAndroid) return 'denied';
  const camera = PermissionsAndroid.PERMISSIONS.CAMERA;
  if (await PermissionsAndroid.check(camera)) return 'granted';
  return mapResult(await PermissionsAndroid.request(camera));
}

export async function requestNotificationsPermissionOS(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  if (sdkVersion < 33) return 'granted';
  const status = await PermissionsAndroid.request(
    'android.permission.POST_NOTIFICATIONS' as any,
  );
  return mapResult(status);
}
