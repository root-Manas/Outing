import { LoadingPlaceholder } from '../LoadingPlaceholder.tsx';
import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { chatPhotoSource } from '../../features/chat/chatPhotoService.ts';
import { Sans } from '../Wordmark.tsx';

export function ChatPhotoPreview({ conversationId, attachmentId, viewer, color }: { conversationId: number; attachmentId: number; viewer: string; color: string }) {
  const [source, setSource] = useState<Awaited<ReturnType<typeof chatPhotoSource>>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setSource(undefined);
    chatPhotoSource(conversationId,attachmentId,viewer).then(
      next => { if (active) setSource(next); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [conversationId,attachmentId,viewer]);
  return (
    <View style={{width: 180, height: 156, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'}}>
      {failed ? <Sans color={color} size={12}>Photo unavailable</Sans> : source
        ? <Image accessibilityLabel="Chat photo" source={source} resizeMethod="resize" resizeMode="cover" onError={() => setFailed(true)}
            style={{width: '100%', height: '100%'}} />
        : <LoadingPlaceholder compact label="Loading photo" />}
    </View>
  );
}
