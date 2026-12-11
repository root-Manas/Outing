import React, { useState } from 'react';
import { Pressable, Text, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';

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


export function NeoBtn({ children, onPress, disabled, invert, small, full, danger, style }: NeoBtnProps) {
  const { t } = useTheme();
  const [pressed, setPressed] = useState(false);

  const bg  = danger ? t.danger : invert ? t.invBg  : t.surface;
  const fg  = danger ? t.inv    : invert ? t.inv    : t.text;
  const bdr = danger ? t.danger : t.borderHi;

  return (
    <Pressable
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={disabled ? undefined : onPress}
      style={[
        {
          backgroundColor: bg,
          borderWidth: 2,
          borderBottomWidth: pressed || danger ? 2 : small ? 3.5 : 4,
          borderColor: bdr,
          borderRadius: 8,
          paddingVertical: small ? 9 : 14,
          paddingHorizontal: small ? 16 : 24,
          opacity: disabled ? 0.35 : 1,
          width: full ? '100%' : undefined,
          alignSelf: full ? 'stretch' : 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        },
        style,
      ]}
    >
      {typeof children === 'string' ? (
        <Text
          style={{
            fontFamily: 'Syne_0',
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
    </Pressable>
  );
}
