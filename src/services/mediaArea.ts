import { AppState } from 'react-native';
import { checkLocationPermissionSilent, getResolvedCurrentLocation } from './locationService';
import { approximatePostArea } from './postMedia';

export async function readMediaArea() {
  // The native picker can resolve just before the application returns to the foreground.
  for (let attempt = 0; AppState.currentState !== 'active' && attempt < 8; attempt++) {
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  }
  if (AppState.currentState !== 'active' || (await checkLocationPermissionSilent()) !== 'granted') return;
  const fix = await getResolvedCurrentLocation();
  const coarse = approximatePostArea({ latitude: fix.latitude, longitude: fix.longitude, label: fix.city });
  return AppState.currentState === 'active' ? coarse : undefined;
}
