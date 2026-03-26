import React from 'react';
import { View, Pressable, Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Wordmark, Syne, Sans } from './Wordmark';
import { sp } from '../theme/tokens';
import { useNavigation } from '@react-navigation/native';
import { useAppStore } from '../store/appStore';

interface HeaderProps {
  title?: string;
  back?: boolean;
  onBack?: () => void;
  right?: React.ReactNode;
  wordmark?: boolean;
  showNotification?: boolean;
}

export function Header({ title, back, onBack, right, wordmark, showNotification = true }: HeaderProps) {
  const { t } = useTheme();
  const navigation = useNavigation<any>();
  const notifications = useAppStore((s) => s.notifications);
  const unreadCount = notifications.filter((item) => !item.read).length;

  return (
    <View
      style={{
        paddingHorizontal: sp.lg,
        paddingVertical: 14,
        backgroundColor: t.bg,
        borderBottomWidth: 2,
        borderBottomColor: t.border,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: sp.md,
      }}
    >
      {back ? (
        <Pressable
          onPress={onBack}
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
          <Text style={{ color: t.text, fontSize: 16 }}>←</Text>
        </Pressable>
      ) : (
        <View style={{ flexShrink: 0 }}>
          {wordmark ? <Wordmark size={20} /> : null}
        </View>
      )}

      {/* Center content (Title) */}
      <View style={{ flex: 1, alignItems: 'center' }}>
        {title ? (
          <Syne size={16} style={{ color: t.text }}>{title}</Syne>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: sp.sm, alignItems: 'center', flexShrink: 0 }}>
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
