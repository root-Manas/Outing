import { PermissionsAndroid, Platform } from 'react-native';
import { clearLocationCache, getResolvedCurrentLocation } from '../src/services/locationService';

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
