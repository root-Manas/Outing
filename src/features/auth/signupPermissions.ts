import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (owner: string) => '@outing.signup.device-setup.' + owner;

type SignupResult = {
  user?: { id: string; identities?: unknown[] } | null;
  session?: { user: { id: string } } | null;
};

export async function rememberNewSignup(result: SignupResult | null) {
  const owner = result?.session?.user.id ||
    (result?.user?.identities?.length ? result.user.id : undefined);
  if (owner) await AsyncStorage.setItem(key(owner), 'pending');
}

export async function hasSignupDeviceOffer(owner: string) {
  return await AsyncStorage.getItem(key(owner)) === 'pending';
}

export async function finishSignupDeviceOffer(owner: string) {
  await AsyncStorage.removeItem(key(owner));
}
