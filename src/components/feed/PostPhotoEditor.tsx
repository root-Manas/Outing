import { LoadingPlaceholder } from '../LoadingPlaceholder.tsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  NativeModules,
  PanResponder,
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
const shapes: CropShape[] = ['Original', 'Square', 'Portrait', 'Wide'];
export function PostPhotoEditor({ source, preview, aspect, filter, crop, busy, onCropModeChange, onEdit }: Props) {
  const { t } = useTheme();
  const { width, height } = useWindowDimensions();
  const [cropping, setCropping] = useState(false);
  useEffect(() => {
    onCropModeChange(cropping);
    return () => onCropModeChange(false);
  }, [cropping, onCropModeChange]);
  const [shape, setShape] = useState<CropShape>('Original');
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 });
  const [thumbs, setThumbs] = useState<Partial<Record<PostPhotoFilter, string>>>({});
  const region = cropRegion(aspect, shape, zoom, center.x, center.y);
  const ratio = (aspect * region.width) / region.height;
  const maxHeight = Math.min(height * 0.48, 480);
  const frameWidth = Math.min(width, maxHeight * ratio);
  const frameHeight = frameWidth / ratio;
  const geom = useRef({ region, frameWidth, frameHeight, zoom });
  geom.current = { region, frameWidth, frameHeight, zoom };
  const start = useRef({ x: 0.5, y: 0.5, scaleX: 1, scaleY: 1, zoom: 1, pinch: 0 });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: e => {
          const { region: r, frameWidth: w, frameHeight: h, zoom: z } = geom.current;
          const [a, b] = e.nativeEvent.touches;
          start.current = {
            x: r.x + r.width / 2,
            y: r.y + r.height / 2,
            scaleX: r.width / w,
            scaleY: r.height / h,
            zoom: z,
            pinch: a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0,
          };
        },
        onPanResponderMove: (e, g) => {
          const [a, b] = e.nativeEvent.touches;
          if (a && b) {
            const span = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
            if (!start.current.pinch) {
              start.current.pinch = span;
              start.current.zoom = geom.current.zoom;
            }
            if (start.current.pinch)
              setZoom(Math.max(1, Math.min(3, (start.current.zoom * span) / start.current.pinch)));
          }
          setCenter({
            x: Math.max(0, Math.min(1, start.current.x - g.dx * start.current.scaleX)),
            y: Math.max(0, Math.min(1, start.current.y - g.dy * start.current.scaleY)),
          });
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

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
  const enterCrop = () => {
    const croppedAspect = (aspect * crop.width) / crop.height;
    const preset =
      shapes.find(
        s =>
          s !== 'Original' &&
          Math.abs((s === 'Square' ? 1 : s === 'Portrait' ? 0.8 : 16 / 9) - croppedAspect) < 0.001,
      ) ?? 'Original';
    const base = cropRegion(aspect, preset, 1, 0.5, 0.5);
    setShape(preset);
    setZoom(Math.max(1, base.width / crop.width));
    setCenter({ x: crop.x + crop.width / 2, y: crop.y + crop.height / 2 });
    setCropping(true);
  };
  return (
    <View style={{ backgroundColor: t.surface, borderRadius: 18, overflow: 'hidden' }}>
      {cropping ? (
        <>
          <View
            style={{
              height: maxHeight,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#111',
            }}
          >
            <View
              accessibilityLabel="Crop preview. Drag to frame or pinch to zoom."
              {...pan.panHandlers}
              style={{ width: frameWidth, height: frameHeight, overflow: 'hidden' }}
            >
              <Image
                source={{ uri: source }}
                resizeMode="stretch"
                style={{
                  position: 'absolute',
                  left: (-frameWidth * region.x) / region.width,
                  top: (-frameHeight * region.y) / region.height,
                  width: frameWidth / region.width,
                  height: frameHeight / region.height,
                }}
              />
              {[1 / 3, 2 / 3].map(n => (
                <React.Fragment key={n}>
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: frameWidth * n,
                      width: 1,
                      backgroundColor: '#ffffff80',
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: frameHeight * n,
                      height: 1,
                      backgroundColor: '#ffffff80',
                    }}
                  />
                </React.Fragment>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 7 }}>
            {shapes.map(s => (
              <Pressable
                key={s}
                onPress={() => {
                  setShape(s);
                  setZoom(1);
                  setCenter({ x: 0.5, y: 0.5 });
                }}
                accessibilityState={{ selected: shape === s }}
                style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 22, backgroundColor: shape === s ? t.text : t.surface }}
              >
                <Sans size={12} color={shape === s ? t.bg : t.text}>
                  {s}
                </Sans>
              </Pressable>
            ))}
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 12,
            }}
          >
            <Pressable disabled={busy} onPress={() => setCropping(false)} style={{ padding: 10 }}>
              <Sans color={t.text}>Cancel</Sans>
            </Pressable>
            <Pressable
              accessibilityLabel="Zoom out"
              onPress={() => setZoom(z => Math.max(1, z - 0.25))}
              style={{ padding: 10 }}
            >
              <Sans color={t.text}>−</Sans>
            </Pressable>
            <Sans size={12} color={t.textSub}>
              {zoom.toFixed(1)}×
            </Sans>
            <Pressable
              accessibilityLabel="Zoom in"
              onPress={() => setZoom(z => Math.min(3, z + 0.25))}
              style={{ padding: 10 }}
            >
              <Sans color={t.text}>＋</Sans>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={async () => {
                if (await onEdit(filter, region)) setCropping(false);
              }}
              style={{ padding: 10 }}
            >
              <Sans weight="700" color={t.text}>
                {busy ? 'Applying…' : 'Apply'}
              </Sans>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <View style={{ height: maxHeight, backgroundColor: t.surfaceHigh }}>
            <Image source={{ uri: preview }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
            <Pressable
              disabled={busy}
              accessibilityLabel="Crop photo"
              onPress={enterCrop}
              style={{
                position: 'absolute',
                right: 12,
                bottom: 12,
                paddingVertical: 8,
                paddingHorizontal: 16,
                borderRadius: 18,
                backgroundColor: t.bg,
              }}
            >
              <Sans size={13} weight="700" color={t.text}>
                Crop
              </Sans>
            </Pressable>
            {busy && (
              <LoadingPlaceholder compact label="Preparing photo"
                style={{ position: 'absolute', alignSelf: 'center', top: '45%' }}
              />
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 12, gap: 10 }}>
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
                    borderWidth: f === filter ? 2 : 1,
                    borderColor: f === filter ? t.accent : t.border,
                    backgroundColor: t.surfaceHigh,
                    borderRadius: 12,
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
        </>
      )}
    </View>
  );
}
