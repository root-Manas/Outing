import React from 'react';
import { View, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Wordmark, Syne, Sans } from './Wordmark';
import { sp } from '../theme/tokens';
import { useNavigation } from '@react-navigation/native';
import { useAppStore } from '../store/appStore';
import { BackArrow } from './BackArrow';

interface HeaderProps {
  title?: string;
  back?: boolean;
  onBack?: () => void;
  right?: React.ReactNode;
  wordmark?: boolean;
  showNotification?: boolean;
}

const HEADER_HEIGHT = 54;

export function Header({ title, back, onBack, right, wordmark, showNotification = true }: HeaderProps) {
  const { t } = useTheme();
  const navigation = useNavigation<any>();
  const notifications = useAppStore((s) => s.notifications);
  const unreadCount = notifications.filter((item) => !item.read).length;

  return (
    <View
      style={{
        height: HEADER_HEIGHT,
        paddingHorizontal: sp.lg,
        backgroundColor: t.bg,
        borderBottomWidth: 2,
        borderBottomColor: t.border,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      {/* Title — absolutely centered, ignoring left/right widths */}
      {title ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Syne size={16} style={{ color: t.text }}>{title}</Syne>
        </View>
      ) : null}

      {/* Left side */}
      <View style={{ flexDirection: 'row', alignItems: 'center', zIndex: 1 }}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={6}
            onPress={onBack ?? (() => navigation.goBack())}
            style={{
              backgroundColor: 'transparent',
              borderWidth: 2,
              borderColor: t.border,
              width: 36,
              height: 36,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: t.shadow,
              shadowOffset: { width: 2, height: 2 },
              shadowOpacity: 1,
              shadowRadius: 0,
              elevation: 2,
            }}
          >
            <BackArrow color={t.text} />
          </Pressable>
        ) : wordmark ? (
          <Wordmark size={20} />
        ) : null}
      </View>

      {/* Spacer */}
      <View style={{ flex: 1 }} />

      {/* Right side */}
      <View style={{ flexDirection: 'row', gap: sp.sm, alignItems: 'center', zIndex: 1 }}>
        {right}
        {showNotification && (
          <Pressable
            onPress={() => navigation.navigate('Notifications')}
            style={{
              borderWidth: 2,
              borderColor: t.border,
              backgroundColor: t.surface,
              paddingHorizontal: 10,
              paddingVertical: 6,
              shadowColor: t.shadow,
              shadowOffset: { width: 2, height: 2 },
              shadowOpacity: 1,
              shadowRadius: 0,
              elevation: 2,
            }}
          >
            <Sans size={11} weight="700" color={t.text}>
              🔔 {unreadCount}
            </Sans>
          </Pressable>
        )}
      </View>
    </View>
  );
}

