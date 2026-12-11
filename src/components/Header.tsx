import React from 'react';
import { View, Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext.tsx';
import { Wordmark, Syne, Sans } from './Wordmark.tsx';
import { sp } from '../theme/tokens.ts';
import { useNavigation } from '@react-navigation/native';
import { useAppStore } from '../store/appStore.ts';
import { BackArrow } from './BackArrow.tsx';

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
        backgroundColor: t.surface,
        borderBottomWidth: 2,
        borderBottomColor: t.borderHi,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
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

      <View style={{ flexDirection: 'row', alignItems: 'center', zIndex: 1 }}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={6}
            onPress={onBack ?? (() => navigation.goBack())}
            style={{
              backgroundColor: t.surface,
              borderWidth: 2,
              borderBottomWidth: 4,
              borderColor: t.borderHi,
              borderRadius: 8,
              width: 36,
              height: 36,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BackArrow color={t.text} />
          </Pressable>
        ) : wordmark ? (
          <Wordmark size={20} />
        ) : null}
      </View>

      <View style={{ flex: 1 }} />

      <View style={{ flexDirection: 'row', gap: sp.sm, alignItems: 'center', zIndex: 1 }}>
        {right}
        {showNotification && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            onPress={() => navigation.navigate('Notifications')}
            style={{
              borderWidth: 2,
              borderBottomWidth: 3.5,
              borderColor: t.borderHi,
              backgroundColor: t.invBg,
              borderRadius: 8,
              paddingHorizontal: 11,
              height: 36,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
              <Path
                d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"
                fill="none"
                stroke={t.inv}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
            <Sans size={12} weight="700" color={t.inv}>
              {unreadCount}
            </Sans>
          </Pressable>
        )}
      </View>
    </View>
  );
}
