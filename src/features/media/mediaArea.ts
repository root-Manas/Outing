import { AppState } from 'react-native';
import { checkLocationPermissionSilent, getResolvedCurrentLocation } from '../outings/locationService.ts';
import { approximatePostArea } from './postMedia.ts';

export async function readMediaArea() {
  for (let attempt = 0; AppState.currentState !== 'active' && attempt < 8; attempt++) {
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  }
  if (AppState.currentState !== 'active' || (await checkLocationPermissionSilent()) !== 'granted') return;
  const fix = await getResolvedCurrentLocation();
  const coarse = approximatePostArea({ latitude: fix.latitude, longitude: fix.longitude, label: fix.city });
  return AppState.currentState === 'active' ? coarse : undefined;
}
