import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

export function useOutingClock() {
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []));
  return now;
}
