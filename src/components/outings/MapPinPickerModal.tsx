import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Sans, Syne } from '../Wordmark.tsx';
import { NeoBtn } from '../NeoBtn.tsx';
import { GmapsPin } from './GmapsPin.tsx';
import { searchVenue, venueWithPin } from '../../features/outings/outingVenue.ts';
import { mapTileUrl } from '../../features/outings/mapboxConfig.ts';
import {
  getCurrentCoordinates,
  requestLocationPermissionOS,
  reverseGeocodePlace,
} from '../../features/outings/locationService.ts';
import { useAppStore } from '../../store/appStore.ts';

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
  return { n, xFloat, yFloat, cx, cy, dx, dy };
}

function shiftLatLng(latitude: number, longitude: number, zoom: number, deltaX: number, deltaY: number) {
  const { n, xFloat, yFloat } = tileCoords(latitude, longitude, zoom);
  const nextX = xFloat - deltaX / TILE_SIZE;
  const nextY = Math.max(0.01, Math.min(n - 0.01, yFloat - deltaY / TILE_SIZE));
  let nextLng = (nextX / n) * 360 - 180;
  while (nextLng > 180) nextLng -= 360;
  while (nextLng < -180) nextLng += 360;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * nextY) / n)));
  const nextLat = Math.max(-85, Math.min(85, (latRad * 180) / Math.PI));
  return { latitude: nextLat, longitude: nextLng };
}

function splitPlaceLabel(label: string) {
  const parts = label.split(',').map((p) => p.trim()).filter(Boolean);
  return {
    title: parts[0] || label || 'Pinned location',
    subtitle: parts.slice(1).join(', '),
  };
}

export function MapPinPickerModal({
  visible,
  initialLatitude,
  initialLongitude,
  initialQuery = '',
  onClose,
  onConfirm,
}: {
  visible: boolean;
  initialLatitude?: number;
  initialLongitude?: number;
  initialQuery?: string;
  onClose: () => void;
  onConfirm: (venueValue: string) => void;
}) {
  const { t, theme } = useTheme();
  const isDark = theme === 'dark';
  const profileLat = useAppStore((s) => s.profile.latitude);
  const profileLng = useAppStore((s) => s.profile.longitude);

  const fallbackLat = typeof profileLat === 'number' && Number.isFinite(profileLat) ? profileLat : 18.5204;
  const fallbackLng = typeof profileLng === 'number' && Number.isFinite(profileLng) ? profileLng : 73.8567;

  const [coords, setCoords] = useState({
    latitude: initialLatitude ?? fallbackLat,
    longitude: initialLongitude ?? fallbackLng,
  });
  const [zoom, setZoom] = useState(15);
  const [boxSize, setBoxSize] = useState({ width: 0, height: 0 });
  const [searchText, setSearchText] = useState(initialQuery);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<{ label: string; latitude: number; longitude: number }[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [placeLabel, setPlaceLabel] = useState('');
  const [resolving, setResolving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [searchNotice, setSearchNotice] = useState('');

  const dragOrigin = useRef<{ latitude: number; longitude: number } | null>(null);
  const pinchStart = useRef<{ dist: number; zoom: number } | null>(null);
  const resolveGen = useRef(0);
  const searchGen = useRef(0);
  const skipNextAutoSearch = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setSearchText(initialQuery);
    setResults([]);
    setSuggestionsOpen(false);
    setSearchNotice('');
    setDragging(false);
    if (typeof initialLatitude === 'number' && typeof initialLongitude === 'number') {
      setCoords({ latitude: initialLatitude, longitude: initialLongitude });
      setZoom(15);
    } else {
      setCoords({ latitude: fallbackLat, longitude: fallbackLng });
      setZoom(14);
    }
    if (initialQuery.trim().length >= 2 && typeof initialLatitude !== 'number') {
      void runSearch(initialQuery, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const q = searchText.trim();
    if (skipNextAutoSearch.current) {
      skipNextAutoSearch.current = false;
      return;
    }
    if (q.length < 2) {
      setResults([]);
      setSuggestionsOpen(false);
      setSearchNotice('');
      return;
    }
    const timer = setTimeout(() => {
      void runSearch(q, false);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText, visible]);

  useEffect(() => {
    if (!visible || dragging) return;
    const gen = ++resolveGen.current;
    setResolving(true);
    const timer = setTimeout(() => {
      void reverseGeocodePlace(coords.latitude, coords.longitude)
        .then((name) => {
          if (gen === resolveGen.current) {
            setPlaceLabel(name || 'Pinned location');
          }
        })
        .catch(() => {
          if (gen === resolveGen.current) setPlaceLabel('Pinned location');
        })
        .finally(() => {
          if (gen === resolveGen.current) setResolving(false);
        });
    }, 180);
    return () => clearTimeout(timer);
  }, [visible, dragging, coords.latitude, coords.longitude]);

  async function runSearch(query = searchText, centerTop = true) {
    const q = query.trim();
    if (q.length < 2) return;
    const gen = ++searchGen.current;
    if (centerTop) Keyboard.dismiss();
    setSearching(true);
    setSearchNotice('');
    try {
      const list = await searchVenue(q);
      if (gen !== searchGen.current) return;
      setResults(list);
      setSuggestionsOpen(list.length > 0);
      if (list.length > 0 && centerTop) {
        setCoords({ latitude: list[0].latitude, longitude: list[0].longitude });
        setZoom(15);
        setPlaceLabel(list[0].label);
        setSuggestionsOpen(false);
      } else if (list.length === 0) {
        setSearchNotice('No places found. Try a street, landmark, or area.');
      }
    } catch {
      if (gen === searchGen.current) setSearchNotice('Search unavailable. Pan the map directly.');
    } finally {
      if (gen === searchGen.current) setSearching(false);
    }
  }

  async function centerOnDevice() {
    setLocating(true);
    setSearchNotice('');
    setSuggestionsOpen(false);
    try {
      if ((await requestLocationPermissionOS()) !== 'granted') {
        setSearchNotice('Allow location permission to jump to your area.');
        return;
      }
      const point = await getCurrentCoordinates();
      setCoords({ latitude: point.latitude, longitude: point.longitude });
      setZoom(15);
    } catch {
      setSearchNotice('Could not read current location.');
    } finally {
      setLocating(false);
    }
  }

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          Keyboard.dismiss();
          setSuggestionsOpen(false);
          setDragging(true);
          dragOrigin.current = { ...coords };
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            pinchStart.current = { dist: Math.hypot(dx, dy), zoom };
          } else {
            pinchStart.current = null;
          }
        },
        onPanResponderMove: (evt, gesture) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.hypot(dx, dy);
            if (!pinchStart.current) {
              pinchStart.current = { dist, zoom };
            } else if (pinchStart.current.dist > 10) {
              const ratio = dist / pinchStart.current.dist;
              const deltaZoom = Math.round(Math.log2(ratio));
              const nextZoom = Math.max(10, Math.min(18, pinchStart.current.zoom + deltaZoom));
              if (nextZoom !== zoom) setZoom(nextZoom);
            }
            return;
          }
          if (!dragOrigin.current) return;
          setCoords(shiftLatLng(dragOrigin.current.latitude, dragOrigin.current.longitude, zoom, gesture.dx, gesture.dy));
        },
        onPanResponderRelease: () => {
          dragOrigin.current = null;
          pinchStart.current = null;
          setDragging(false);
        },
        onPanResponderTerminate: () => {
          dragOrigin.current = null;
          pinchStart.current = null;
          setDragging(false);
        },
      }),
    [coords, zoom],
  );

  // 5x5 tile grid prevents blank edges during fast drags
  const { tiles, offsetX, offsetY } = useMemo(() => {
    const { n, cx, cy, dx, dy } = tileCoords(coords.latitude, coords.longitude, zoom);
    const list: { key: string; uri: string; col: number; row: number }[] = [];
    for (let row = 0; row < 5; row++) {
      const ty = cy + (row - 2);
      if (ty < 0 || ty >= n) continue;
      for (let col = 0; col < 5; col++) {
        const tx = ((cx + (col - 2)) % n + n) % n;
        list.push({
          key: `${zoom}-${tx}-${ty}-${isDark ? 'd' : 'l'}`,
          uri: mapTileUrl(zoom, tx, ty, isDark),
          col,
          row,
        });
      }
    }
    return { tiles: list, offsetX: TILE_SIZE * 2 + dx, offsetY: TILE_SIZE * 2 + dy };
  }, [coords.latitude, coords.longitude, zoom, isDark]);

  const leftOrigin = boxSize.width / 2 - offsetX;
  const topOrigin = boxSize.height / 2 - offsetY;
  const selectedParts = splitPlaceLabel(placeLabel);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: 2,
            borderBottomColor: t.borderHi,
            backgroundColor: t.surface,
          }}
        >
          <Syne size={18} style={{ color: t.text }}>Choose Location</Syne>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close map picker"
            onPress={onClose}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 2,
              borderBottomWidth: 3,
              borderColor: t.borderHi,
              backgroundColor: t.surfaceHigh,
            }}
          >
            <Sans size={12} weight="700" color={t.text}>Close</Sans>
          </Pressable>
        </View>

        <View style={{ padding: 12, gap: 8, backgroundColor: t.surface, borderBottomWidth: 2, borderBottomColor: t.borderHi, zIndex: 20 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: t.bg,
                borderRadius: 10,
                borderWidth: 2,
                borderBottomWidth: 3.5,
                borderColor: t.borderHi,
                paddingHorizontal: 12,
              }}
            >
              <TextInput
                accessibilityLabel="Search location on map"
                placeholder="Search cafe, park, street, or area"
                placeholderTextColor={t.textMute}
                value={searchText}
                onFocus={() => { if (results.length > 0) setSuggestionsOpen(true); }}
                onChangeText={(val) => setSearchText(val)}
                onSubmitEditing={() => { void runSearch(searchText, true); }}
                returnKeyType="search"
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  color: t.text,
                  fontFamily: 'DMSans_1',
                  fontSize: 14,
                }}
              />
              {searching ? (
                <ActivityIndicator size="small" color={t.textMute} />
              ) : searchText.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => {
                    setSearchText('');
                    setResults([]);
                    setSuggestionsOpen(false);
                    setSearchNotice('');
                  }}
                  style={{ paddingLeft: 8, paddingVertical: 4 }}
                >
                  <Sans size={14} weight="700" color={t.textMute}>✕</Sans>
                </Pressable>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={searching || searchText.trim().length < 2}
              onPress={() => { void runSearch(searchText, true); }}
              style={{
                paddingHorizontal: 14,
                height: 44,
                borderRadius: 10,
                borderWidth: 2,
                borderBottomWidth: 3.5,
                borderColor: t.borderHi,
                backgroundColor: t.invBg,
                justifyContent: 'center',
                opacity: searching || searchText.trim().length < 2 ? 0.5 : 1,
              }}
            >
              <Sans size={13} weight="700" color={t.inv}>Go</Sans>
            </Pressable>
          </View>

          {searchNotice !== '' && (
            <Sans size={12} color={t.textSub}>{searchNotice}</Sans>
          )}
        </View>

        <View style={{ flex: 1, position: 'relative' }}>
          <View
            style={{ flex: 1, overflow: 'hidden', backgroundColor: t.surfaceHigh }}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setBoxSize({ width, height });
            }}
            {...panResponder.panHandlers}
          >
            {boxSize.width > 0 &&
              tiles.map((tile) => (
                <Image
                  key={tile.key}
                  source={{ uri: tile.uri, headers: TILE_HEADERS }}
                  style={{
                    position: 'absolute',
                    width: TILE_SIZE,
                    height: TILE_SIZE,
                    left: leftOrigin + tile.col * TILE_SIZE,
                    top: topOrigin + tile.row * TILE_SIZE,
                  }}
                />
              ))}

            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: boxSize.width / 2 - 13,
                top: boxSize.height / 2 - (dragging ? 38 : 31),
                width: 26,
                height: 36,
                alignItems: 'center',
                justifyContent: 'flex-start',
              }}
            >
              <GmapsPin lifted={dragging} />
            </View>

            <View style={{ position: 'absolute', right: 14, top: 14, gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zoom in"
                onPress={() => setZoom((z) => Math.min(18, z + 1))}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderBottomWidth: 3.5,
                  borderColor: t.borderHi,
                  backgroundColor: t.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sans size={18} weight="700" color={t.text}>+</Sans>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zoom out"
                onPress={() => setZoom((z) => Math.max(10, z - 1))}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderBottomWidth: 3.5,
                  borderColor: t.borderHi,
                  backgroundColor: t.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sans size={18} weight="700" color={t.text}>−</Sans>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Center on my location"
                disabled={locating}
                onPress={() => { void centerOnDevice(); }}
                style={{
                  paddingHorizontal: 10,
                  height: 38,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderBottomWidth: 3.5,
                  borderColor: t.borderHi,
                  backgroundColor: t.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sans size={11} weight="700" color={t.text}>{locating ? '…' : 'Near me'}</Sans>
              </Pressable>
            </View>

            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 12,
                bottom: 12,
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 8,
                borderWidth: 1.5,
                borderColor: t.borderHi,
                backgroundColor: t.surface,
              }}
            >
              <Sans size={10} weight="600" color={t.text}>Drag or pinch map to adjust pin</Sans>
            </View>
          </View>

          {suggestionsOpen && results.length > 0 && (
            <View
              style={{
                position: 'absolute',
                top: 8,
                left: 12,
                right: 12,
                maxHeight: 250,
                backgroundColor: t.surface,
                borderRadius: 12,
                borderWidth: 2,
                borderBottomWidth: 4,
                borderColor: t.borderHi,
                overflow: 'hidden',
                zIndex: 30,
              }}
            >
              <ScrollView keyboardShouldPersistTaps="handled">
                {results.map((item, idx) => {
                  const parts = splitPlaceLabel(item.label);
                  return (
                    <Pressable
                      key={`${item.latitude}-${item.longitude}-${idx}`}
                      onPress={() => {
                        Keyboard.dismiss();
                        skipNextAutoSearch.current = true;
                        setSearchText(parts.title);
                        setCoords({ latitude: item.latitude, longitude: item.longitude });
                        setZoom(15);
                        setPlaceLabel(item.label);
                        setSuggestionsOpen(false);
                      }}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 11,
                        borderBottomWidth: idx < results.length - 1 ? 1 : 0,
                        borderBottomColor: t.border,
                        gap: 2,
                      }}
                    >
                      <Sans size={13} weight="700" color={t.text} numberOfLines={1}>{parts.title}</Sans>
                      {!!parts.subtitle && (
                        <Sans size={11} color={t.textMute} numberOfLines={1}>{parts.subtitle}</Sans>
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>

        <View
          style={{
            padding: 16,
            gap: 10,
            borderTopWidth: 2,
            borderTopColor: t.borderHi,
            backgroundColor: t.surface,
          }}
        >
          <View style={{ gap: 3 }}>
            <Sans size={10} weight="700" color={t.textMute} style={{ letterSpacing: 0.8 }}>SELECTED LOCATION</Sans>
            <Syne size={16} style={{ color: t.text }} numberOfLines={1}>
              {dragging ? 'Move map to place pin…' : resolving ? 'Finding place name…' : selectedParts.title}
            </Syne>
            {!!selectedParts.subtitle && !dragging && (
              <Sans size={12} color={t.textSub} numberOfLines={1}>{selectedParts.subtitle}</Sans>
            )}
            <Sans size={11} color={t.textMute}>
              {coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)}
            </Sans>
          </View>
          <NeoBtn
            full
            invert
            disabled={dragging}
            onPress={() => {
              onConfirm(venueWithPin(placeLabel || 'Pinned location', coords.latitude, coords.longitude));
              onClose();
            }}
          >
            Confirm Location
          </NeoBtn>
        </View>
      </View>
    </Modal>
  );
}
