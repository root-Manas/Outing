import { PermissionsAndroid, Platform } from 'react-native';
import { clearLocationCache, getCurrentCoordinates, getResolvedCurrentLocation, readHomeLocationFix } from '../src/features/outings/locationService.ts';

const mockRead = jest.fn();
jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true, default: {
    setRNConfiguration: jest.fn(),
    getCurrentPosition: (...args: unknown[]) => mockRead(...args),
  },
}));

const fix = { coords: { latitude: 18.52, longitude: 73.85 } };
const originalOs = Platform.OS;
beforeEach(() => {
  clearLocationCache();
  Platform.OS = 'android';
  mockRead.mockReset();
});
afterEach(() => { Platform.OS = originalOs; jest.restoreAllMocks(); });

it('reads Home GPS only with existing fine permission', async () => {
  const permission = jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  await expect(readHomeLocationFix()).resolves.toBeNull();
  expect(mockRead).not.toHaveBeenCalled();
  permission.mockResolvedValue(true);
  const timestamp = Date.now() - 500;
  mockRead.mockImplementation(success => success({ coords: { ...fix.coords, accuracy: 12 }, timestamp }));
  await expect(readHomeLocationFix()).resolves.toEqual({ ...fix.coords, timestamp });
  expect(mockRead.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true, maximumAge: 10_000 });
});

it.each([
  [60_001, 8], [-10_000, 8], [100, 101], [100, -1], [100, undefined],
])('rejects a Home fix aged %s ms with %s metre accuracy', async (age, accuracy) => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  mockRead.mockImplementation(success => success({ coords: { ...fix.coords, accuracy }, timestamp: Date.now() - Number(age) }));
  await expect(readHomeLocationFix()).resolves.toBeNull();
});

it('rejects native mock-provider positions even when they are fresh and precise', async () => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  mockRead.mockImplementation(success => success({ mocked: true, coords: { ...fix.coords, accuracy: 4 }, timestamp: Date.now() }));
  await expect(readHomeLocationFix()).resolves.toBeNull();
});

it('uses the network provider when the user granted approximate location only', async () => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ address: { city: 'Pune' } }) } as Response);
  mockRead.mockImplementation(success => success(fix));
  await expect(getResolvedCurrentLocation()).resolves.toEqual({ ...fix.coords, city: 'Pune' });
  expect(mockRead.mock.calls[0][2].enableHighAccuracy).toBe(false);
  await getResolvedCurrentLocation();
  expect(mockRead).toHaveBeenCalledTimes(1);
});

it('falls back to GPS when the network provider has no fix and retains coordinates if geocoding fails', async () => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  mockRead.mockImplementationOnce((_success, failure) => failure({ code: 3 }))
    .mockImplementationOnce(success => success(fix));
  await expect(getResolvedCurrentLocation()).resolves.toEqual({ ...fix.coords, city: '' });
  expect(mockRead.mock.calls.map(call => call[2].enableHighAccuracy)).toEqual([false, true]);
});

it('provides a usable GPS fix before a slow city lookup completes', async () => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  let finishGeocoding!: (r: Response) => void;
  jest.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(resolve => { finishGeocoding = resolve; }));
  mockRead.mockImplementation(success => success(fix));
  const delivered = new Promise<void>(resolve => {
    void getResolvedCurrentLocation(undefined, coords => { expect(coords).toEqual(fix.coords); resolve(); });
  });
  await delivered;
  await Promise.resolve();
  finishGeocoding({ ok: true, json: async () => ({ address: { city: 'Pune' } }) } as Response);
});

it('uses a recent precise Android network fix when satellite positioning times out', async () => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  const timestamp = Date.now() - 500;
  mockRead.mockImplementationOnce((_success, fail) => fail({ code: 3 }))
    .mockImplementationOnce(success => success({ coords: { ...fix.coords, accuracy: 25 }, timestamp }));
  await expect(readHomeLocationFix()).resolves.toEqual({ ...fix.coords, timestamp });
  expect(mockRead.mock.calls.map(call => call[2].enableHighAccuracy)).toEqual([true, false]);
});

it('retries an inaccurate satellite position using a sufficiently precise network position', async () => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  const timestamp = Date.now() - 100;
  mockRead.mockImplementationOnce(success => success({coords: {...fix.coords, accuracy: 120}, timestamp}))
    .mockImplementationOnce(success => success({coords: {...fix.coords, accuracy: 9}, timestamp}));
  await expect(getCurrentCoordinates()).resolves.toEqual(fix.coords);
});

it('reports approximate-only permission for an explicit Android venue pin', async () => {
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  await expect(getCurrentCoordinates()).rejects.toThrow('precise location');
  expect(mockRead).not.toHaveBeenCalled();
});

it('allows the iOS geolocation provider to request permission for an explicit venue pin', async () => {
  Platform.OS = 'ios';
  const geo = jest.requireMock('@react-native-community/geolocation').default;
  mockRead.mockImplementation(success => success({coords: {...fix.coords, accuracy: 5}, timestamp: Date.now()}));
  await expect(getCurrentCoordinates()).resolves.toEqual(fix.coords);
  expect(geo.setRNConfiguration).toHaveBeenLastCalledWith(expect.objectContaining({
    authorizationLevel: 'whenInUse', skipPermissionRequests: false,
  }));
});
