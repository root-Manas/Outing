import React, { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';
import { Sans, Syne } from './Wordmark.tsx';

export interface AppDialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

interface DialogState {
  title: string;
  message?: string;
  buttons?: AppDialogButton[];
}

type Listener = (next: DialogState | null) => void;
const listeners = new Set<Listener>();

export function showAppAlert(title: string, message?: string, buttons?: AppDialogButton[]) {
  const payload: DialogState = {
    title,
    message,
    buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }],
  };
  listeners.forEach((fn) => fn(payload));
}

export function AppDialog({
  visible,
  title,
  message,
  buttons,
  onDismiss,
  inline = false,
}: {
  visible: boolean;
  title: string;
  message?: string;
  buttons?: AppDialogButton[];
  onDismiss: () => void;
  inline?: boolean;
}) {
  const { t } = useTheme();
  if (!visible) return null;

  const resolvedButtons: AppDialogButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];
  const stacked = resolvedButtons.length > 2;

  const content = (
    <Pressable
      onPress={onDismiss}
      style={{
        flex: 1,
        backgroundColor: t.overlay,
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <Pressable
        onPress={(e) => e.stopPropagation()}
        style={{
          backgroundColor: t.bg,
          borderRadius: 16,
          borderWidth: 2,
          borderBottomWidth: 5,
          borderColor: t.borderHi,
          overflow: 'hidden',
        }}
      >
        <View style={{ padding: 20, gap: 8, borderBottomWidth: 2, borderBottomColor: t.borderHi }}>
          <Syne size={18} style={{ color: t.text }}>
            {title}
          </Syne>
          {!!message && (
            <Sans size={13} color={t.textSub} style={{ lineHeight: 20 }}>
              {message}
            </Sans>
          )}
        </View>
        <View
          style={{
            padding: 16,
            flexDirection: stacked ? 'column' : 'row',
            gap: 8,
            backgroundColor: t.surface,
          }}
        >
          {resolvedButtons.map((btn, idx) => {
            const isDestructive = btn.style === 'destructive';
            const isCancel = btn.style === 'cancel';
            const isPrimary = !isDestructive && !isCancel && idx === resolvedButtons.length - 1;
            const bg = isDestructive ? t.danger : isPrimary ? t.invBg : t.surface;
            const fg = isDestructive || isPrimary ? t.inv : t.text;
            return (
              <Pressable
                key={`${btn.text}-${idx}`}
                accessibilityRole="button"
                onPress={() => {
                  onDismiss();
                  btn.onPress?.();
                }}
                style={{
                  ...(stacked ? {} : { flex: 1 }),
                  minHeight: 42,
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderBottomWidth: 3.5,
                  borderColor: isDestructive ? t.danger : t.borderHi,
                  backgroundColor: bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sans size={13} weight="700" color={fg}>
                  {btn.text}
                </Sans>
              </Pressable>
            );
          })}
        </View>
      </Pressable>
    </Pressable>
  );

  if (inline) {
    return (
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100 }}>
        {content}
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={onDismiss}
    >
      {content}
    </Modal>
  );
}

export function InAppAlertHost() {
  const [dialog, setDialog] = useState<DialogState | null>(null);

  useEffect(() => {
    const listener: Listener = (next) => setDialog(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return (
    <AppDialog
      visible={!!dialog}
      title={dialog?.title || ''}
      message={dialog?.message}
      buttons={dialog?.buttons}
      onDismiss={() => setDialog(null)}
    />
  );
}
