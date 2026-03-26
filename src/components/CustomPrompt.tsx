import React from 'react';
import { View, Modal, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Syne, Sans } from './Wordmark';
import { sp } from '../theme/tokens';

interface CustomPromptProps {
  visible: boolean;
  title: string;
  message: string;
  primaryAction: string;
  secondaryAction?: string;
  onPrimary: () => void;
  onSecondary?: () => void;
  onClose?: () => void;
}

export function CustomPrompt({
  visible,
  title,
  message,
  primaryAction,
  secondaryAction,
  onPrimary,
  onSecondary,
  onClose
}: CustomPromptProps) {
  const { t } = useTheme();

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose || onSecondary}>
      <View style={{
        flex: 1, backgroundColor: 'rgba(0,0,0,0.4)',
        alignItems: 'center', justifyContent: 'center',
        padding: sp.xl
      }}>
        {/* Backdrop Tap */}
        <Pressable style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} onPress={onClose || onSecondary} />

        {/* Modal Card */}
        <View style={{
          backgroundColor: t.bg,
          width: '100%',
          borderWidth: 2, borderColor: t.border,
          shadowColor: t.shadow, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 5,
        }}>
          {/* Header Line */}
          <View style={{ height: 4, backgroundColor: t.text, width: '100%' }} />

          <View style={{ padding: sp.lg }}>
            <Syne size={20} style={{ color: t.text, marginBottom: sp.sm }}>{title}</Syne>
            <Sans size={14} color={t.textDim} style={{ lineHeight: 20 }}>{message}</Sans>
          </View>

          <View style={{ flexDirection: 'row', borderTopWidth: 2, borderTopColor: t.border }}>
            {secondaryAction && (
              <Pressable
                onPress={onSecondary}
                style={{ flex: 1, paddingVertical: 16, alignItems: 'center', borderRightWidth: 2, borderRightColor: t.border, backgroundColor: t.surface }}
              >
                <Sans size={14} weight="700" color={t.textMute}>{secondaryAction}</Sans>
              </Pressable>
            )}
            <Pressable
              onPress={onPrimary}
              style={{ flex: 1, paddingVertical: 16, alignItems: 'center', backgroundColor: t.text }}
            >
              <Sans size={14} weight="700" color={t.bg}>{primaryAction}</Sans>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
