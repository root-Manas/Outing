import { useEffect, useState } from 'react';

declare const process: { env: { FEED_MEDIA_ORIGIN?: string } };
const origin = process.env.FEED_MEDIA_ORIGIN?.trim();

// Keep the result in this screen's memory. No account token or device ID goes to the edge.
export function useApproximateCity(owner: string | undefined, enabled: boolean) {
  const [area, setArea] = useState<{ owner: string; city: string }>();
  useEffect(() => {
    if (!owner || !enabled || !origin || !/^https:\/\/[a-z0-9.-]+\/?$/i.test(origin)) {
      setArea(undefined);
      return;
    }
    const controller = new AbortController();
    void fetch(origin.replace(/\/$/, '') + '/area', {signal: controller.signal, credentials: 'omit'})
      .then(async response => {
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && typeof data.city === 'string') setArea({ owner, city: data.city });
      }).catch(() => {});
    return () => controller.abort();
  }, [owner, enabled]);
  return enabled && area?.owner === owner ? area?.city : undefined;
}
