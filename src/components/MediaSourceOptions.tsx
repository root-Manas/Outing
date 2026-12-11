import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';
import { Sans } from './Wordmark.tsx';
import type { MediaSource } from '../features/media/captureMedia.ts';

export function MediaSourceOptions({ choose, disabled }: {choose: (source: MediaSource) => void; disabled?: boolean}) {
  const { t } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {([['library','Library'],['photo','Take photo'],['video','Record video']] as const).map(([source,label]) => (
        <Pressable key={source} accessibilityRole="button" accessibilityLabel={source === 'library' ? 'Choose photo or video' : label}
          disabled={disabled} onPress={() => choose(source)}
          style={{ minHeight: 42, justifyContent: 'center', backgroundColor: t.surface, borderWidth: 2, borderBottomWidth: 3.5, borderColor: t.borderHi, borderRadius: 8, paddingHorizontal: 14 }}>
          <Sans size={13} weight="700" color={t.text}>{label}</Sans>
        </Pressable>
      ))}
    </View>
  );
}
