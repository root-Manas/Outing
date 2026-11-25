import { Linking, PermissionsAndroid, Platform } from 'react-native';

const isAndroid = Platform.OS === 'android';
const sdkVersion = Number(Platform.Version);

export type PermissionCheckResult = 'granted' | 'denied' | 'blocked';

// ════════════════════════════════════════════════════════════════════
//  SILENT CHECKS — No UI, just reads current OS state
// ════════════════════════════════════════════════════════════════════

export async function checkLocationPermissionSilent(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  const approximate = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION);
  return approximate ? 'granted' : 'denied';
}

export async function checkMediaPermissionSilent(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';

  if (sdkVersion < 33) {
    const status = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
    );
    return status ? 'granted' : 'denied';
  }

  const imageStatus = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES,
  );
  const videoStatus = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
  );
  return (imageStatus || videoStatus) ? 'granted' : 'denied';
}

export async function checkCameraPermissionSilent(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  const status = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.CAMERA,
  );
  return status ? 'granted' : 'denied';
}

export async function checkNotificationsPermissionSilent(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  // POST_NOTIFICATIONS only exists on Android 13+ (API 33)
  if (sdkVersion < 33) return 'granted';
  const status = await PermissionsAndroid.check(
    'android.permission.POST_NOTIFICATIONS' as any,
  );
  return status ? 'granted' : 'denied';
}

export async function checkContactsPermissionSilent(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  const status = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
  );
  return status ? 'granted' : 'denied';
}

// ════════════════════════════════════════════════════════════════════
//  OS REQUESTS — Triggers the native permission dialog
// ════════════════════════════════════════════════════════════════════

function mapResult(status: string): PermissionCheckResult {
  if (status === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
  if (status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
  return 'denied';
}

export async function requestLocationPermissionOS(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  const { ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS;
  const statuses = await PermissionsAndroid.requestMultiple([ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION]);
  return mapResult(statuses[ACCESS_COARSE_LOCATION]);
}

export async function requestMediaPermissionOS(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';

  if (sdkVersion < 33) {
    const status = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
    );
    return mapResult(status);
  }

  const result = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES,
    PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
  ]);

  const imageStatus = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES];
  const videoStatus = result[PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO];

  if (
    imageStatus === PermissionsAndroid.RESULTS.GRANTED
    || videoStatus === PermissionsAndroid.RESULTS.GRANTED
  ) return 'granted';

  if (
    imageStatus === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
    || videoStatus === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
  ) return 'blocked';

  return 'denied';
}

export async function requestCameraPermissionOS(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  const status = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.CAMERA,
  );
  return mapResult(status);
}

export async function requestNotificationsPermissionOS(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  // POST_NOTIFICATIONS only required on Android 13+ (API 33)
  if (sdkVersion < 33) return 'granted';
  const status = await PermissionsAndroid.request(
    'android.permission.POST_NOTIFICATIONS' as any,
  );
  return mapResult(status);
}

export async function requestContactsPermissionOS(): Promise<PermissionCheckResult> {
  if (!isAndroid) return 'granted';
  const status = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
  );
  return mapResult(status);
}

// ════════════════════════════════════════════════════════════════════
//  UTILITIES
// ════════════════════════════════════════════════════════════════════

/**
 * Opens the device Settings app for this application.
 */
export function openAppSettings(): void {
  Linking.openSettings().catch(() => {});
}
