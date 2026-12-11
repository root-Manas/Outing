import React from 'react';
import { View, Modal, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';
import { Syne, Sans } from './Wordmark.tsx';
import { sp } from '../theme/tokens.ts';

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
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose || onSecondary}>
      <View style={{
        flex: 1, backgroundColor: t.overlay,
        alignItems: 'center', justifyContent: 'center',
        padding: sp.xl
      }}>
        <Pressable style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} onPress={onClose || onSecondary} />

        <View style={{
          backgroundColor: t.surface,
          width: '100%',
          borderRadius: 16,
          borderWidth: 2,
          borderBottomWidth: 5,
          borderColor: t.borderHi,
          overflow: 'hidden',
        }}>
          <View style={{ padding: sp.lg }}>
            <Syne size={20} style={{ color: t.text, marginBottom: sp.sm }}>{title}</Syne>
            <Sans size={14} color={t.textSub} style={{ lineHeight: 20 }}>{message}</Sans>
          </View>

          <View style={{ flexDirection: 'row', borderTopWidth: 2, borderTopColor: t.borderHi }}>
            {secondaryAction && (
              <Pressable
                onPress={onSecondary}
                style={{ flex: 1, paddingVertical: 15, alignItems: 'center', borderRightWidth: 2, borderRightColor: t.borderHi, backgroundColor: t.surface }}
              >
                <Sans size={14} weight="700" color={t.text}>{secondaryAction}</Sans>
              </Pressable>
            )}
            <Pressable
              onPress={onPrimary}
              style={{ flex: 1, paddingVertical: 15, alignItems: 'center', backgroundColor: t.invBg }}
            >
              <Sans size={14} weight="700" color={t.inv}>{primaryAction}</Sans>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
