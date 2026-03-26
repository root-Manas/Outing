import React, { useState, useRef } from 'react';
import { Pressable, Text, ViewStyle, Animated } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

interface NeoBtnProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  invert?: boolean;
  small?: boolean;
  full?: boolean;
  danger?: boolean;
  style?: ViewStyle;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function NeoBtn({ children, onPress, disabled, invert, small, full, danger, style }: NeoBtnProps) {
  const { t } = useTheme();
  const [pressed, setPressed] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const bg  = danger ? t.danger : invert ? t.invBg  : t.surface;
  const fg  = danger ? '#fff'   : invert ? t.inv    : t.text;
  const bdr = danger ? t.danger : invert ? t.inv    : t.border;

  const handlePressIn = () => {
    if (disabled) return;
    setPressed(true);
    Animated.spring(scaleAnim, {
      toValue: 0.95,
      useNativeDriver: true,
      bounciness: 12,
      speed: 20,
    }).start();
  };

  const handlePressOut = () => {
    setPressed(false);
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      bounciness: 12,
      speed: 20,
    }).start();
  };

  return (
    <AnimatedPressable
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={disabled ? undefined : onPress}
      style={[
        {
          backgroundColor: bg,
          borderWidth: 2,
          borderColor: bdr,
          borderRadius: 0,
          paddingVertical: small ? 9 : 15,
          paddingHorizontal: small ? 16 : 24,
          opacity: disabled ? 0.3 : 1,
          width: full ? '100%' : undefined,
          alignSelf: full ? 'stretch' : 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          ...(pressed || danger
            ? {}
            : {
                shadowColor: invert ? t.bg : t.shadow,
                shadowOffset: { width: small ? 2 : 4, height: small ? 2 : 4 },
                shadowOpacity: 1,
                shadowRadius: 0,
                elevation: small ? 2 : 4,
              }),
          transform: [
            { scale: scaleAnim }, 
            ...(pressed ? [{ translateX: 2 }, { translateY: 2 }] as any : [])
          ],
        },
        style,
      ]}
    >
      {typeof children === 'string' ? (
        <Text
          style={{
            fontFamily: 'Syne_800ExtraBold',
            fontWeight: '800',
            fontSize: small ? 12 : 15,
            color: fg,
            letterSpacing: -0.15,
          }}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </AnimatedPressable>
  );
}
