import { LoadingPlaceholder } from '../LoadingPlaceholder.tsx';
import React, { useEffect, useState } from 'react';
import {
  Image,
  NativeModules,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  cropRegion,
  postPhotoFilters,
  photoFilterMatrix,
  type CropRegion,
  type CropShape,
  type PostPhotoFilter,
} from '../../features/media/postMedia.ts';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans } from '../Wordmark.tsx';

type Props = {
  source: string;
  preview: string;
  aspect: number;
  filter: PostPhotoFilter;
  crop: CropRegion;
  busy: boolean;
  onCropModeChange: (editing: boolean) => void;
  onEdit: (filter: PostPhotoFilter, crop: CropRegion) => Promise<boolean>;
};

const shapeOptions: { shape: CropShape; label: string }[] = [
  { shape: 'Original', label: 'Original' },
  { shape: 'Square', label: '1:1' },
  { shape: 'Portrait', label: '4:5' },
  { shape: 'Wide', label: '16:9' },
];

export function PostPhotoEditor({ source, preview, aspect, filter, crop, busy, onCropModeChange, onEdit }: Props) {
  const { t } = useTheme();
  const { height } = useWindowDimensions();
  const [thumbs, setThumbs] = useState<Partial<Record<PostPhotoFilter, string>>>({});
  const maxHeight = Math.min(height * 0.44, 420);

  useEffect(() => {
    onCropModeChange(false);
  }, [onCropModeChange]);

  const croppedAspect = (aspect * crop.width) / crop.height;
  const activeShape: CropShape =
    shapeOptions.find(
      (opt) =>
        opt.shape !== 'Original' &&
        Math.abs((opt.shape === 'Square' ? 1 : opt.shape === 'Portrait' ? 0.8 : 16 / 9) - croppedAspect) < 0.02,
    )?.shape ?? 'Original';

  useEffect(() => {
    let active = true;
    const files: string[] = [];
    setThumbs({});
    void (async () => {
      for (const f of postPhotoFilters) {
        if (!active) break;
        try {
          const uri: string = await NativeModules.OutingPostMedia.edit(
            source,
            photoFilterMatrix(f),
            crop.x,
            crop.y,
            crop.width,
            crop.height,
            true,
          );
          if (!active) {
            NativeModules.OutingPostMedia.discard(uri);
            break;
          }
          files.push(uri);
          setThumbs(existing => ({ ...existing, [f]: uri }));
        } catch {
        }
      }
    })();
    return () => {
      active = false;
      files.forEach(file => NativeModules.OutingPostMedia.discard(file));
    };
  }, [source, crop]);

  return (
    <View style={{ backgroundColor: t.surface, overflow: 'hidden' }}>
      <View style={{ height: maxHeight, backgroundColor: t.surfaceHigh, borderTopWidth: 2, borderBottomWidth: 2, borderColor: t.borderHi }}>
        <Image source={{ uri: preview }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
        {busy && (
          <LoadingPlaceholder
            compact
            label="Preparing photo"
            style={{ position: 'absolute', alignSelf: 'center', top: '45%' }}
          />
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10 }}>
        {shapeOptions.map(({ shape, label }) => {
          const selected = activeShape === shape;
          return (
            <Pressable
              key={shape}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              disabled={busy}
              onPress={() => {
                const nextRegion = cropRegion(aspect, shape, 1, 0.5, 0.5);
                void onEdit(filter, nextRegion);
              }}
              style={{
                flex: 1,
                minHeight: 34,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 8,
                borderWidth: 2,
                borderBottomWidth: 3.5,
                borderColor: t.borderHi,
                backgroundColor: selected ? t.invBg : t.surface,
              }}
            >
              <Sans size={12} weight="700" color={selected ? t.inv : t.text}>
                {label}
              </Sans>
            </Pressable>
          );
        })}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 14, gap: 10 }}>
        {postPhotoFilters.map(f => (
          <Pressable
            key={f}
            accessibilityRole="button"
            accessibilityState={{ selected: f === filter }}
            accessibilityLabel={f + ' photo filter'}
            disabled={busy}
            onPress={() => {
              if (f !== filter) void onEdit(f, crop);
            }}
            style={{ width: 68, alignItems: 'center', gap: 6 }}
          >
            <View
              style={{
                width: '100%',
                height: 52,
                borderWidth: 2,
                borderBottomWidth: f === filter ? 4 : 3,
                borderColor: f === filter ? t.borderHi : t.border,
                backgroundColor: t.surfaceHigh,
                borderRadius: 10,
                overflow: 'hidden',
              }}
            >
              {thumbs[f] ? (
                <Image
                  source={{ uri: thumbs[f] }}
                  resizeMode="cover"
                  style={{ width: '100%', height: '100%' }}
                />
              ) : (
                <LoadingPlaceholder compact label="Preparing photo" style={{ flex: 1 }} />
              )}
            </View>
            <Sans
              size={11}
              weight={f === filter ? '700' : '500'}
              color={f === filter ? t.text : t.textMute}
            >
              {f}
            </Sans>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
