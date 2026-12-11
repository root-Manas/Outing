import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, type AppearancePreference } from '../theme/ThemeContext.tsx';
import { requestCameraPermissionOS, requestLocationPermissionOS } from '../features/permissions/permissionService.ts';
import { setPushEnabled } from '../features/notifications/pushRegistration.ts';
import { setRecommendationPreferences } from '../features/outings/recommendationPreferences.ts';
import { setProfilePrivacy } from '../features/profile/userSettings.ts';
import { Sans, Syne } from './Wordmark.tsx';
import { NeoBtn } from './NeoBtn.tsx';

const options = [
  { id: 'location', title: 'Location', detail: 'Show distances and nearby outings around you.', action: 'Allow' },
  { id: 'push', title: 'Notifications', detail: 'Get messages, approvals, and outing reminders.', action: 'Enable' },
  { id: 'camera', title: 'Camera', detail: 'Take photos and record videos for posts and stories.', action: 'Allow' },
] as const;
type Choice = typeof options[number]['id'];

export function PermissionGate({ owner, onClose }: { owner: string; onClose: () => void }) {
  const { t, preference, setPreference } = useTheme();
  const insets = useSafeAreaInsets();
  const pending = useRef(false);
  const [busy, setBusy] = useState<string>();
  const [done, setDone] = useState<Partial<Record<Choice, string>>>({});
  const [discoveryOn, setDiscoveryOn] = useState(true);
  const [privateProfile, setPrivateProfile] = useState(false);
  const [error, setError] = useState('');

  const choose = async (choice: Choice) => {
    if (pending.current || done[choice]) return;
    pending.current = true;
    setBusy(choice);
    setError('');
    try {
      let result = '';
      if (choice === 'location') {
        result = await requestLocationPermissionOS() === 'granted' ? 'Allowed' : 'Off';
      } else if (choice === 'push') {
        await setPushEnabled(owner, true);
        result = 'Enabled';
      } else {
        result = await requestCameraPermissionOS() === 'granted' ? 'Allowed' : 'Off';
      }
      if (result) setDone(previous => ({ ...previous, [choice]: result }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not finish this step. You can continue and try later.');
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  };

  const toggleDiscovery = async () => {
    if (pending.current) return;
    const next = !discoveryOn;
    setDiscoveryOn(next);
    pending.current = true;
    setBusy('discovery');
    try {
      await setRecommendationPreferences(owner, next);
    } catch {
      setDiscoveryOn(!next);
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  };

  const togglePrivacy = async () => {
    if (pending.current) return;
    const next = !privateProfile;
    setPrivateProfile(next);
    pending.current = true;
    setBusy('privacy');
    try {
      await setProfilePrivacy(owner, next);
    } catch {
      setPrivateProfile(!next);
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  };

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: t.overlay }]}>
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: t.bg, borderColor: t.borderHi, paddingBottom: Math.max(insets.bottom + 14, 24) },
          ]}
        >
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <Syne size={28} style={{ color: t.text }}>Set up this device</Syne>
            <Sans size={14} color={t.textMute}>
              Configure permissions and preferences now so you do not need to dig into Settings later.
            </Sans>

            {options.map(option => (
              <View key={option.id} style={[styles.row, { borderColor: t.borderHi }]}>
                <View style={styles.label}>
                  <Sans size={15} weight="700" color={t.text}>{option.title}</Sans>
                  <Sans size={13} color={t.textMute}>{option.detail}</Sans>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={option.title + ', ' + (done[option.id] || option.action)}
                  disabled={!!busy || !!done[option.id]}
                  onPress={() => { void choose(option.id); }}
                  style={[
                    styles.action,
                    {
                      backgroundColor: done[option.id] ? t.invBg : t.surface,
                      borderColor: t.borderHi,
                    },
                  ]}
                >
                  <Sans size={12} weight="700" color={done[option.id] ? t.inv : t.text}>
                    {done[option.id] || (busy === option.id ? 'Opening…' : option.action)}
                  </Sans>
                </Pressable>
              </View>
            ))}

            <View style={[styles.row, { borderColor: t.borderHi }]}>
              <View style={styles.label}>
                <Sans size={15} weight="700" color={t.text}>Personalized discovery</Sans>
                <Sans size={13} color={t.textMute}>Tailor nearby outings to your activity picks.</Sans>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={!!busy}
                onPress={() => { void toggleDiscovery(); }}
                style={[styles.action, { backgroundColor: discoveryOn ? t.invBg : t.surface, borderColor: t.borderHi }]}
              >
                <Sans size={12} weight="700" color={discoveryOn ? t.inv : t.text}>
                  {discoveryOn ? 'On' : 'Off'}
                </Sans>
              </Pressable>
            </View>

            <View style={[styles.row, { borderColor: t.borderHi }]}>
              <View style={styles.label}>
                <Sans size={15} weight="700" color={t.text}>Profile visibility</Sans>
                <Sans size={13} color={t.textMute}>Choose who can find and view your profile.</Sans>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={!!busy}
                onPress={() => { void togglePrivacy(); }}
                style={[styles.action, { backgroundColor: privateProfile ? t.invBg : t.surface, borderColor: t.borderHi }]}
              >
                <Sans size={12} weight="700" color={privateProfile ? t.inv : t.text}>
                  {privateProfile ? 'Private' : 'Public'}
                </Sans>
              </Pressable>
            </View>

            <View style={[styles.themeRow, { borderColor: t.borderHi }]}>
              <Sans size={14} weight="700" color={t.text}>Appearance</Sans>
              <View style={styles.themePills}>
                {(['system', 'light', 'dark'] as AppearancePreference[]).map(mode => {
                  const active = preference === mode;
                  return (
                    <Pressable
                      key={mode}
                      accessibilityRole="button"
                      onPress={() => setPreference(mode)}
                      style={[
                        styles.themePill,
                        { backgroundColor: active ? t.invBg : t.surface, borderColor: t.borderHi },
                      ]}
                    >
                      <Sans size={12} weight="700" color={active ? t.inv : t.text}>
                        {mode[0].toUpperCase() + mode.slice(1)}
                      </Sans>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {error ? <Sans size={13} color={t.danger}>{error}</Sans> : null}
            <NeoBtn full invert onPress={onClose}>Continue</NeoBtn>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderRightWidth: 2,
  },
  content: { paddingHorizontal: 20, paddingTop: 22, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderTopWidth: 2 },
  label: { flex: 1, gap: 3 },
  action: {
    minHeight: 40,
    minWidth: 76,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3.5,
  },
  themeRow: { paddingVertical: 12, borderTopWidth: 2, gap: 8 },
  themePills: { flexDirection: 'row', gap: 8 },
  themePill: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
