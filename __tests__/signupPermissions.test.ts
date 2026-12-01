import AsyncStorage from '@react-native-async-storage/async-storage';
import { finishSignupDeviceOffer, hasSignupDeviceOffer, rememberNewSignup } from '../src/features/auth/signupPermissions.ts';

jest.mock('@react-native-async-storage/async-storage', () => {
  const values = new Map<string, string>();
  return {
    setItem: async (key: string, value: string) => { values.set(key,value); },
    getItem: async (key: string) => values.get(key) ?? null,
    removeItem: async (key: string) => { values.delete(key); },
    clear: async () => values.clear(),
  };
});

beforeEach(() => AsyncStorage.clear());

test('an existing or obfuscated signup response never schedules device prompts', async () => {
  await rememberNewSignup({user:{id:'old',identities:[]}});
  await expect(hasSignupDeviceOffer('old')).resolves.toBe(false);
  await expect(hasSignupDeviceOffer('already-onboarded')).resolves.toBe(false);
});

test('a genuine signup that needs email confirmation can claim its own offer once', async () => {
  await rememberNewSignup({user:{id:'new',identities:[{}]}});
  await expect(hasSignupDeviceOffer('another')).resolves.toBe(false);
  await expect(hasSignupDeviceOffer('new')).resolves.toBe(true);
  await finishSignupDeviceOffer('new');
  await expect(hasSignupDeviceOffer('new')).resolves.toBe(false);
});

test('immediate signup uses the actual Supabase session owner', async () => {
  await rememberNewSignup({user:{id:'other'},session:{user:{id:'new'}}});
  await expect(hasSignupDeviceOffer('new')).resolves.toBe(true);
  await expect(hasSignupDeviceOffer('other')).resolves.toBe(false);
});
