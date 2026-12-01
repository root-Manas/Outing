import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext.tsx';
import { invitePhoneContact } from '../features/people/contactInvitation.ts';
import { requestCameraPermissionOS } from '../features/permissions/permissionService.ts';
import { setPushEnabled } from '../features/notifications/pushRegistration.ts';
import { Sans, Syne } from './Wordmark.tsx';
import { NeoBtn } from './NeoBtn.tsx';

const options = [
  { id: 'push', title: 'Notifications', detail: 'Get messages and updates about your outings.', action: 'Enable' },
  { id: 'camera', title: 'Camera', detail: 'Take photos and record videos for posts and stories.', action: 'Allow' },
  { id: 'invite', title: 'Invite a friend', detail: 'Pick one contact and review the text before sending.', action: 'Choose' },
] as const;
type Choice = typeof options[number]['id'];

export function PermissionGate({ owner, onClose }: { owner: string; onClose: () => void }) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const pending = useRef(false);
  const [busy, setBusy] = useState<Choice>();
  const [done, setDone] = useState<Partial<Record<Choice, string>>>({});
  const [error, setError] = useState('');

  const choose = async (choice: Choice) => {
    if (pending.current || done[choice]) return;
    pending.current = true;
    setBusy(choice);
    setError('');
    try {
      let result = '';
      if (choice === 'push') {
        await setPushEnabled(owner, true);
        result = 'Enabled';
      } else if (choice === 'camera') {
        result = await requestCameraPermissionOS() === 'granted' ? 'Allowed' : 'Off';
      } else if (await invitePhoneContact()) {
        result = 'Opened';
      }
      if (result) setDone(previous => ({ ...previous, [choice]: result }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not finish this step. You can continue and try later.');
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  };

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: t.overlay }]}>
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: t.bg, paddingBottom: Math.max(insets.bottom + 14, 24) }]}>
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <Syne size={30} style={{ color: t.text }}>Set up this device</Syne>
            <Sans size={14} color={t.textMute}>Choose what you’d like to use. Every step is optional.</Sans>
            {options.map(option => (
              <View key={option.id} style={[styles.row, { borderColor: t.border }]}>
                <View style={styles.label}>
                  <Sans size={15} weight="700" color={t.text}>{option.title}</Sans>
                  <Sans size={13} color={t.textMute}>{option.detail}</Sans>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={option.title + ', ' + (done[option.id] || option.action)}
                  disabled={!!busy || !!done[option.id]} onPress={() => { void choose(option.id); }}
                  style={[styles.action, { backgroundColor: t.surfaceHigh }]}>
                  <Sans size={13} weight="700" color={t.text}>{done[option.id] || (busy === option.id ? 'Opening…' : option.action)}</Sans>
                </Pressable>
              </View>
            ))}
            {error ? <Sans size={13} color={t.danger}>{error}</Sans> : null}
            <NeoBtn full onPress={onClose}>Continue</NeoBtn>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  content: { paddingHorizontal: 22, paddingTop: 24, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  label: { flex: 1, gap: 4 },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12 },
});
