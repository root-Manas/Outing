import { useCallback, useEffect, useRef, useState } from 'react';

export function useTransientNotice(timeoutMs = 2600): [string | null, (text: string | null) => void] {
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const push = useCallback((text: string | null) => {
    setNotice(text);
    if (timer.current !== undefined) { clearTimeout(timer.current); timer.current = undefined; }
    if (text === null) return;
    timer.current = setTimeout(() => setNotice(null), timeoutMs);
  }, [timeoutMs]);
  useEffect(() => () => { if (timer.current !== undefined) clearTimeout(timer.current); }, []);
  return [notice, push];
}
