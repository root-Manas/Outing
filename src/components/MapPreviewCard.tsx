import React, { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, View } from 'react-native';
import { showAppAlert } from './AppDialog.tsx';
import { useTheme } from '../theme/ThemeContext.tsx';
import { Sans } from './Wordmark.tsx';
import { venueMapsUrl } from '../features/outings/outingVenue.ts';
import { mapTileUrl } from '../features/outings/mapboxConfig.ts';
import { GmapsPin } from './outings/GmapsPin.tsx';
import { reverseGeocodePlace } from '../features/outings/locationService.ts';

const TILE_SIZE = 256;
const TILE_HEADERS = { 'User-Agent': 'Outing-App/1.0 (https://outing.app)' };

function tileCoords(latitude: number, longitude: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, latitude));
  const xFloat = ((longitude + 180) / 360) * n;
  const latRad = (clampedLat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const cx = Math.floor(xFloat);
  const cy = Math.floor(yFloat);
  const dx = (xFloat - cx) * TILE_SIZE;
  const dy = (yFloat - cy) * TILE_SIZE;
  return { n, cx, cy, dx, dy };
}

export function MapPreviewCard({
  latitude,
  longitude,
  label,
  zoom = 15,
  height = 160,
  mapsQuery,
  showFooter = true,
  embedded = false,
}: {
  latitude: number;
  longitude: number;
  label?: string;
  zoom?: number;
  height?: number;
  mapsQuery?: string;
  showFooter?: boolean;
  embedded?: boolean;
}) {
  const { t, theme } = useTheme();
  const isDark = theme === 'dark';
  const [boxWidth, setBoxWidth] = useState(0);
  const [tileErrors, setTileErrors] = useState(0);
  const [resolvedLabel, setResolvedLabel] = useState('');

  const valid = Number.isFinite(latitude) && Math.abs(latitude) <= 90
    && Number.isFinite(longitude) && Math.abs(longitude) <= 180;

  const needsResolve = !label || /^pinned location$/i.test(label.trim());

  useEffect(() => {
    setTileErrors(0);
  }, [latitude, longitude, zoom]);

  useEffect(() => {
    setResolvedLabel('');
    if (!valid || !needsResolve) return;
    let active = true;
    void reverseGeocodePlace(latitude, longitude).then((name) => {
      if (active && name) setResolvedLabel(name);
    });
    return () => { active = false; };
  }, [valid, needsResolve, latitude, longitude]);

  const { tiles, offsetX, offsetY } = useMemo(() => {
    if (!valid) return { tiles: [], offsetX: 0, offsetY: 0 };
    const { n, cx, cy, dx, dy } = tileCoords(latitude, longitude, zoom);
    const list: { key: string; uri: string; col: number; row: number }[] = [];
    for (let row = 0; row < 3; row++) {
      const ty = cy + (row - 1);
      if (ty < 0 || ty >= n) continue;
      for (let col = 0; col < 3; col++) {
        const tx = ((cx + (col - 1)) % n + n) % n;
        list.push({
          key: `${zoom}-${tx}-${ty}-${isDark ? 'd' : 'l'}`,
          uri: mapTileUrl(zoom, tx, ty, isDark),
          col,
          row,
        });
      }
    }
    return { tiles: list, offsetX: TILE_SIZE + dx, offsetY: TILE_SIZE + dy };
  }, [latitude, longitude, zoom, valid, isDark]);

  if (!valid) return null;

  const mapsTarget = mapsQuery || `${latitude},${longitude}`;
  const openMaps = () => {
    void Linking.openURL(venueMapsUrl(mapsTarget)).catch(() =>
      showAppAlert('Could not open Maps', 'Try again in a moment.'),
    );
  };

  return (
    <View
      style={embedded ? { overflow: 'hidden', backgroundColor: t.surface } : {
        borderRadius: 12,
        borderWidth: 2,
        borderBottomWidth: 4,
        borderColor: t.borderHi,
        backgroundColor: t.surface,
        overflow: 'hidden',
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${label || 'location'} in Maps`}
        onPress={openMaps}
        onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}
        style={{ height, backgroundColor: t.surfaceHigh, overflow: 'hidden', position: 'relative' }}
      >
        {boxWidth > 0 && tileErrors < 9 && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: TILE_SIZE * 3,
              height: TILE_SIZE * 3,
              left: boxWidth / 2 - offsetX,
              top: height / 2 - offsetY,
            }}
          >
            {tiles.map((tile) => (
              <Image
                key={tile.key}
                source={{ uri: tile.uri, headers: TILE_HEADERS }}
                onError={() => setTileErrors((c) => c + 1)}
                style={{
                  position: 'absolute',
                  left: tile.col * TILE_SIZE,
                  top: tile.row * TILE_SIZE,
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                }}
              />
            ))}
          </View>
        )}

        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            marginLeft: -13,
            marginTop: -31,
            alignItems: 'center',
          }}
        >
          <GmapsPin />
        </View>

        {embedded && (
          <View
            style={{
              position: 'absolute',
              right: 10,
              bottom: 10,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 8,
              borderWidth: 2,
              borderBottomWidth: 3,
              borderColor: t.borderHi,
              backgroundColor: t.surface,
            }}
          >
            <Sans size={11} weight="700" color={t.text}>Open Maps ↗</Sans>
          </View>
        )}
      </Pressable>

      {showFooter && !embedded && (() => {
        const displayTitle = (needsResolve ? resolvedLabel : label) || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        const parts = displayTitle.split(',').map((p) => p.trim()).filter(Boolean);
        const heading = parts[0] || displayTitle;
        const sub = parts.slice(1).join(', ') || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        return (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 14,
              paddingVertical: 11,
              borderTopWidth: 2,
              borderTopColor: t.borderHi,
              backgroundColor: t.surface,
              gap: 10,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Sans size={13} weight="700" color={t.text} numberOfLines={1}>{heading}</Sans>
              <Sans size={11} color={t.textMute} numberOfLines={1}>{sub}</Sans>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${heading} in Maps`}
              onPress={openMaps}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 2,
                borderBottomWidth: 3,
                borderColor: t.borderHi,
                backgroundColor: t.invBg,
              }}
            >
              <Sans size={11} weight="700" color={t.inv}>Open Maps ↗</Sans>
            </Pressable>
          </View>
        );
      })()}
    </View>
  );
}
