import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { Sans } from '../Wordmark';
import { DevMenu } from './DevMenu';
import { DevLogger } from './DevLogger';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const BUTTON_SIZE = 34;

export function DevTrigger({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [errorCount, setErrorCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const pulse = useRef(new Animated.Value(1)).current;
  const dragging = useRef(false);
  const lastDragAt = useRef(0);

  const pan = useRef(
    new Animated.ValueXY({
      x: SCREEN_W - BUTTON_SIZE - 16,
      y: SCREEN_H - insets.bottom - 88,
    }),
  ).current;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 12 || Math.abs(gs.dy) > 12,
      onPanResponderGrant: () => {
        dragging.current = false;
        const currentX = (pan.x as any).__getValue ? (pan.x as any).__getValue() : 0;
        const currentY = (pan.y as any).__getValue ? (pan.y as any).__getValue() : 0;
        pan.setOffset({ x: currentX, y: currentY });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: (_, gs) => {
        if (Math.abs(gs.dx) > 2 || Math.abs(gs.dy) > 2) dragging.current = true;
        Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false })(_, gs);
      },
      onPanResponderRelease: () => {
        if (dragging.current) {
          lastDragAt.current = Date.now();
        }
        dragging.current = false;
        pan.flattenOffset();
        const currentX = (pan.x as any).__getValue ? (pan.x as any).__getValue() : 0;
        const currentY = (pan.y as any).__getValue ? (pan.y as any).__getValue() : 0;
        const minX = 8;
        const maxX = SCREEN_W - BUTTON_SIZE - 8;
        const minY = insets.top + 8;
        const maxY = SCREEN_H - BUTTON_SIZE - insets.bottom - 8;
        const clampedX = Math.max(minX, Math.min(maxX, currentX));
        const clampedY = Math.max(minY, Math.min(maxY, currentY));
        Animated.spring(pan, {
          toValue: { x: clampedX, y: clampedY },
          useNativeDriver: false,
          speed: 25,
          bounciness: 6,
        }).start();
      },
    }),
  ).current;

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      const currentX = (pan.x as any).__getValue ? (pan.x as any).__getValue() : 0;
      const currentY = (pan.y as any).__getValue ? (pan.y as any).__getValue() : 0;
      const minX = 8;
      const maxX = window.width - BUTTON_SIZE - 8;
      const minY = insets.top + 8;
      const maxY = window.height - BUTTON_SIZE - insets.bottom - 8;
      const clampedX = Math.max(minX, Math.min(maxX, currentX));
      const clampedY = Math.max(minY, Math.min(maxY, currentY));
      pan.setValue({ x: clampedX, y: clampedY });
    });
    return () => sub.remove();
  }, [insets.bottom, insets.top, pan]);

  const refreshBadge = useCallback(() => {
    const errors = DevLogger.getEntries().filter((entry) => entry.level === 'error').length;
    setErrorCount(errors);
    setPaused(DevLogger.isPaused());
  }, []);

  useEffect(() => {
    DevLogger.init();
    const unsub = DevLogger.subscribe(refreshBadge);
    refreshBadge();
    return () => {
      unsub();
      DevLogger.destroy();
    };
  }, [refreshBadge]);

  useEffect(() => {
    if (errorCount < 1 || menuOpen) {
      pulse.stopAnimation();
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.08, duration: 350, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      pulse.setValue(1);
    };
  }, [errorCount, menuOpen, pulse]);

  if (!__DEV__) return <>{children}</>;

  return (
    <View style={{ flex: 1 }}>
      {children}

      <Animated.View
        style={[
          pan.getLayout(),
          {
            position: 'absolute',
            zIndex: 9999,
            width: BUTTON_SIZE,
            height: BUTTON_SIZE,
            transform: [{ scale: pulse }],
          },
        ]}
        {...panResponder.panHandlers}
      >
        <Pressable
          hitSlop={8}
          onPress={() => {
            // Ignore tap immediately after a drag release.
            if (Date.now() - lastDragAt.current < 180) {
              return;
            }
            setMenuOpen(true);
          }}
          onLongPress={() => {
            const nowPaused = DevLogger.togglePaused();
            setPaused(nowPaused);
          }}
          delayLongPress={250}
          style={{
            flex: 1,
            backgroundColor: paused ? t.textDim : t.text,
            borderWidth: 2,
            borderColor: errorCount > 0 ? t.danger : t.border,
            borderRadius: BUTTON_SIZE / 2,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: t.shadow,
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: 0.4,
            shadowRadius: 4,
            elevation: 8,
          }}
        >
          <Sans size={13} weight="700" color={t.bg}>{paused ? '⏸' : '⚙'}</Sans>
        </Pressable>

        {errorCount > 0 ? (
          <View
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              backgroundColor: '#ef4444',
              minWidth: 16,
              height: 16,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 4,
              borderWidth: 2,
              borderColor: t.bg,
            }}
          >
            <Sans size={8} weight="700" color="#fff">{errorCount > 99 ? '99+' : errorCount}</Sans>
          </View>
        ) : null}
      </Animated.View>

      <DevMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </View>
  );
}
