import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';

import { useTheme } from '../theme/ThemeContext';
import { themes, type ThemeTokens } from '../theme/tokens';

const WORDMARK_LETTERS = ['O', 'u', 't', 'i', 'n', 'g'] as const;
const LETTER_STAGGER_MS = 65;
const WORDMARK_START_MS = 250;
const DOT_DROP_MS = 1050;
const BAR_START_MS = 2000;
const TAGLINE_START_MS = 2350;
const FOOTER_START_MS = 2700;
const BAR_WIDTH = 56;

export interface SplashScreenProps {
  /** True once store hydration and initial session restore have settled. */
  ready: boolean;
  /** Called once the splash fade-out completes. */
  onFinish: () => void;
}

/**
 * Animated splash stage for Outing with masked wordmark rise,
 * bouncing accent dot, left-anchored bar reveal, and reduce-motion support.
 */
export function SplashScreen({ ready, onFinish }: SplashScreenProps) {
  const { theme, t } = useTheme();
  const styles = splashStyles[theme];
  const [animDone, setAnimDone] = useState(false);
  const [skipRequested, setSkipRequested] = useState(false);

  const dismissedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const containerOpacity = useRef(new Animated.Value(1)).current;

  const letterAnims = useRef(
    WORDMARK_LETTERS.map(() => ({
      translateY: new Animated.Value(64),
      opacity: new Animated.Value(0),
    })),
  ).current;

  const dotTranslateY = useRef(new Animated.Value(-72)).current;
  const dotOpacity = useRef(new Animated.Value(0)).current;

  const barScaleX = useRef(new Animated.Value(0)).current;
  const barTranslateX = useRef(
    barScaleX.interpolate({
      inputRange: [0, 1],
      outputRange: [-BAR_WIDTH / 2, 0],
    }),
  ).current;

  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const taglineTranslateY = useRef(new Animated.Value(10)).current;

  const footerOpacity = useRef(new Animated.Value(0)).current;
  const footerTranslateY = useRef(new Animated.Value(8)).current;

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    Animated.timing(containerOpacity, {
      toValue: 0,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      onFinishRef.current();
    });
  }, [containerOpacity]);

  useEffect(() => {
    let cancelled = false;
    let masterAnim: Animated.CompositeAnimation | null = null;
    let reduceMotionTimer: ReturnType<typeof setTimeout> | null = null;

    const applyStaticFinalState = () => {
      letterAnims.forEach((anim) => {
        anim.translateY.setValue(0);
        anim.opacity.setValue(1);
      });
      dotTranslateY.setValue(0);
      dotOpacity.setValue(1);
      barScaleX.setValue(1);
      taglineOpacity.setValue(1);
      taglineTranslateY.setValue(0);
      footerOpacity.setValue(1);
      footerTranslateY.setValue(0);
      reduceMotionTimer = setTimeout(() => {
        if (!cancelled) setAnimDone(true);
      }, 500);
    };

    const startChoreography = (reduceMotion: boolean) => {
      if (cancelled) return;
      if (reduceMotion) {
        applyStaticFinalState();
        return;
      }

      const letterAnimations = letterAnims.map((anim, index) =>
        Animated.parallel([
          Animated.timing(anim.translateY, {
            toValue: 0,
            duration: 480,
            delay: WORDMARK_START_MS + index * LETTER_STAGGER_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(anim.opacity, {
            toValue: 1,
            duration: 220,
            delay: WORDMARK_START_MS + index * LETTER_STAGGER_MS,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      );

      const dotAnimation = Animated.sequence([
        Animated.delay(DOT_DROP_MS),
        Animated.parallel([
          Animated.timing(dotOpacity, {
            toValue: 1,
            duration: 80,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(dotTranslateY, {
            toValue: 0,
            duration: 320,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(dotTranslateY, {
          toValue: -18,
          duration: 140,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(dotTranslateY, {
          toValue: 0,
          duration: 140,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(dotTranslateY, {
          toValue: -6,
          duration: 100,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(dotTranslateY, {
          toValue: 0,
          duration: 100,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]);

      const barAnimation = Animated.sequence([
        Animated.delay(BAR_START_MS),
        Animated.timing(barScaleX, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);

      const taglineAnimation = Animated.parallel([
        Animated.timing(taglineOpacity, {
          toValue: 1,
          duration: 420,
          delay: TAGLINE_START_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(taglineTranslateY, {
          toValue: 0,
          duration: 420,
          delay: TAGLINE_START_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);

      const footerAnimation = Animated.parallel([
        Animated.timing(footerOpacity, {
          toValue: 1,
          duration: 380,
          delay: FOOTER_START_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(footerTranslateY, {
          toValue: 0,
          duration: 380,
          delay: FOOTER_START_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);

      masterAnim = Animated.parallel([
        ...letterAnimations,
        dotAnimation,
        barAnimation,
        taglineAnimation,
        footerAnimation,
      ]);

      masterAnim.start(({ finished }) => {
        if (finished && !cancelled) {
          setAnimDone(true);
        }
      });
    };

    if (typeof AccessibilityInfo?.isReduceMotionEnabled === 'function') {
      AccessibilityInfo.isReduceMotionEnabled()
        .then((enabled) => startChoreography(Boolean(enabled)))
        .catch(() => startChoreography(false));
    } else {
      startChoreography(false);
    }

    return () => {
      cancelled = true;
      if (reduceMotionTimer) clearTimeout(reduceMotionTimer);
      masterAnim?.stop();
    };
  }, [
    barScaleX,
    dotOpacity,
    dotTranslateY,
    footerOpacity,
    footerTranslateY,
    letterAnims,
    taglineOpacity,
    taglineTranslateY,
  ]);

  useEffect(() => {
    if (ready && (animDone || skipRequested)) {
      dismiss();
    }
  }, [ready, animDone, skipRequested, dismiss]);

  const handlePress = () => {
    setSkipRequested(true);
    if (ready) {
      dismiss();
    }
  };

  return (
    <Animated.View style={[styles.overlay, { opacity: containerOpacity }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
      <Pressable
        style={styles.stage}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel="Outing splash screen"
        accessibilityHint={ready ? 'Tap to continue' : undefined}
      >
        <View style={styles.centerBlock}>
          <View style={styles.wordmarkRow}>
            {WORDMARK_LETTERS.map((letter, index) => (
              <View key={`${letter}-${index}`} style={styles.letterMask}>
                <Animated.Text
                  style={[
                    styles.wordmarkText,
                    {
                      opacity: letterAnims[index].opacity,
                      transform: [{ translateY: letterAnims[index].translateY }],
                    },
                  ]}
                >
                  {letter}
                </Animated.Text>
              </View>
            ))}
            <Animated.Text
              style={[
                styles.wordmarkDot,
                {
                  opacity: dotOpacity,
                  transform: [{ translateY: dotTranslateY }],
                },
              ]}
            >
              .
            </Animated.Text>
          </View>

          <Animated.View
            style={[
              styles.bar,
              {
                transform: [{ translateX: barTranslateX }, { scaleX: barScaleX }],
              },
            ]}
          />

          <Animated.Text
            style={[
              styles.tagline,
              {
                opacity: taglineOpacity,
                transform: [{ translateY: taglineTranslateY }],
              },
            ]}
          >
            Find your people. Make a plan nearby.
          </Animated.Text>
        </View>

        <Animated.Text
          style={[
            styles.footer,
            {
              opacity: footerOpacity,
              transform: [{ translateY: footerTranslateY }],
            },
          ]}
        >
          Free to join · Community-first
        </Animated.Text>
      </Pressable>
    </Animated.View>
  );
}

const createSplashStyles = (t: ThemeTokens) => StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    backgroundColor: t.bg,
  },
  stage: {
    flex: 1,
    backgroundColor: t.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  centerBlock: {
    alignItems: 'center',
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  letterMask: {
    overflow: 'hidden',
  },
  wordmarkText: {
    fontFamily: 'Syne_0',
    fontWeight: '800',
    fontSize: 52,
    lineHeight: 62,
    letterSpacing: -2,
    color: t.text,
  },
  wordmarkDot: {
    fontFamily: 'Syne_0',
    fontWeight: '800',
    fontSize: 52,
    lineHeight: 62,
    color: t.accent,
  },
  bar: {
    width: BAR_WIDTH,
    height: 2,
    borderRadius: 1,
    backgroundColor: t.text,
    marginTop: 18,
    marginBottom: 16,
  },
  tagline: {
    fontFamily: 'DMSans_1',
    fontSize: 16,
    lineHeight: 23,
    color: t.text,
    textAlign: 'center',
  },
  footer: {
    position: 'absolute',
    bottom: 48,
    fontFamily: 'DMSans_0',
    fontSize: 12,
    letterSpacing: 0.4,
    color: t.textMute,
    textAlign: 'center',
  },
});

const splashStyles = { light: createSplashStyles(themes.light), dark: createSplashStyles(themes.dark) };
