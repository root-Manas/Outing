import React, { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import Video, { BufferingStrategyType, type ReactVideoProps } from 'react-native-video';

const bufferConfig = {
  minBufferMs: 2000,
  maxBufferMs: 6000,
  bufferForPlaybackMs: 500,
  bufferForPlaybackAfterRebufferMs: 1000,
  backBufferDurationMs: 0,
  maxHeapAllocationPercent: 0.05,
};

function subscribeToAppState(notify: () => void) {
  const listener = AppState.addEventListener('change', notify);
  return () => listener.remove();
}

const isForeground = () => AppState.currentState === 'active';

export function BoundedVideo({ uri, ...props }: Omit<ReactVideoProps, 'source'> & { uri: string }) {
  const foreground = useSyncExternalStore(subscribeToAppState, isForeground);
  if (!foreground) return null;
  return <Video {...props} source={{ uri, bufferConfig }} bufferingStrategy={BufferingStrategyType.DEPENDING_ON_MEMORY}
    preferredForwardBufferDuration={6} maxBitRate={3000000} playInBackground={false} playWhenInactive={false} />;
}
