import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { HOME_FIX_MAX_AGE_MS, readHomeLocationFix, type Coordinates } from './locationService.ts';

export function useHomeCoordinates(): Coordinates | null {
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);

  useFocusEffect(useCallback(() => {
    let generation = 0;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;

    function stop() {
      generation++;
      if (refresh !== undefined) clearTimeout(refresh);
      if (expiry !== undefined) clearTimeout(expiry);
      setCoordinates(null);
    }

    async function update(current: number) {
      const fix = await readHomeLocationFix();
      if (current !== generation) return;
      if (expiry !== undefined) clearTimeout(expiry);
      const remaining = fix ? fix.timestamp + HOME_FIX_MAX_AGE_MS - Date.now() : 0;
      if (fix && remaining > 0) {
        setCoordinates({ latitude: fix.latitude, longitude: fix.longitude });
        expiry = setTimeout(() => setCoordinates(null), remaining);
      } else {
        setCoordinates(null);
      }
      refresh = setTimeout(() => { void update(current); }, 45_000);
    }

    if (AppState.currentState == null || AppState.currentState === 'active') void update(generation);
    const subscription = AppState.addEventListener('change', state => {
      stop();
      if (state === 'active') void update(generation);
    });
    return () => { subscription.remove(); stop(); };
  }, []));

  return coordinates;
}
