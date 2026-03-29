import React, { useEffect, useRef } from 'react';
import { View, Modal, Pressable, Animated, Easing, Linking } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Syne, Sans } from './Wordmark';
import { NeoBtn } from './NeoBtn';
import { sp } from '../theme/tokens';

export type PermissionType = 'location' | 'media' | 'camera' | 'notifications' | 'contacts';

interface PermissionGateProps {
  visible: boolean;
  type: PermissionType;
  /** When true, shows "Open Settings" instead of "Continue" (for NEVER_ASK_AGAIN case) */
  settingsMode?: boolean;
  onAllow: () => void;
  onDeny: () => void;
}

interface PermissionPreset {
  icon: string;
  title: string;
  body: string;
  benefit: string;
  allowLabel: string;
}

const PRESETS: Record<PermissionType, PermissionPreset> = {
  location: {
    icon: '📍',
    title: 'Discover nearby\noutings',
    body: 'Outing uses your location to find groups, activities, and events happening near you.',
    benefit: 'Better discovery • Hyper-local results',
    allowLabel: 'Enable Location',
  },
  media: {
    icon: '🖼️',
    title: 'Share your\nmoments',
    body: 'Allow media access so you can upload photos and videos to your posts and profile.',
    benefit: 'Post photos • Update avatar • Share clips',
    allowLabel: 'Allow Media Access',
  },
  camera: {
    icon: '📷',
    title: 'Capture the\naction',
    body: 'Take photos and videos directly from Outing to share with your crew.',
    benefit: 'Quick capture • Stories • Profile photos',
    allowLabel: 'Allow Camera',
  },
  notifications: {
    icon: '🔔',
    title: 'Stay in\nthe loop',
    body: 'Get notified when your crew plans outings, responds to your posts, or sends you messages.',
    benefit: 'Outing alerts • Chat messages • RSVP updates',
    allowLabel: 'Enable Notifications',
  },
  contacts: {
    icon: '👥',
    title: 'Find your\nfriends',
    body: 'Outing can check your contacts to help you find people you already know. Your data stays private.',
    benefit: 'Instant connections • Skip the search',
    allowLabel: 'Allow Contacts',
  },
};

const SETTINGS_PRESETS: Record<PermissionType, { title: string; body: string }> = {
  location: {
    title: 'Location is\nturned off',
    body: 'Location access was previously denied. Open Settings to enable it and unlock discovery features.',
  },
  media: {
    title: 'Media access\nis turned off',
    body: 'Media access was previously denied. Open Settings to enable it so you can share photos and videos.',
  },
  camera: {
    title: 'Camera is\nturned off',
    body: 'Camera access was previously denied. Open Settings to enable it for taking photos and videos.',
  },
  notifications: {
    title: 'Notifications\nare turned off',
    body: 'Notification access was previously denied. Open Settings to enable it and never miss an outing update.',
  },
  contacts: {
    title: 'Contacts access\nis turned off',
    body: 'Contacts access was previously denied. Open Settings to enable it so you can find friends on Outing.',
  },
};

export function PermissionGate({ visible, type, settingsMode, onAllow, onDeny }: PermissionGateProps) {
  const { t } = useTheme();
  const preset = PRESETS[type];
  const settingsPreset = SETTINGS_PRESETS[type];

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    if (visible) {
      fadeAnim.setValue(0);
      scaleAnim.setValue(0.88);
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 250,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          bounciness: 10,
          speed: 14,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, fadeAnim, scaleAnim]);

  const handleAllow = () => {
    if (settingsMode) {
      Linking.openSettings().catch(() => {});
      onDeny();
      return;
    }
    onAllow();
  };

  if (!visible) return null;

  const title = settingsMode ? settingsPreset.title : preset.title;
  const body = settingsMode ? settingsPreset.body : preset.body;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onDeny}>
      <Animated.View
        style={{
          flex: 1,
          backgroundColor: t.overlay,
          alignItems: 'center',
          justifyContent: 'center',
          padding: sp.xl,
          opacity: fadeAnim,
        }}
      >
        {/* Backdrop tap */}
        <Pressable
          style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
          onPress={onDeny}
        />

        {/* Card */}
        <Animated.View
          style={{
            width: '100%',
            backgroundColor: t.bg,
            borderWidth: 2,
            borderColor: t.border,
            shadowColor: t.shadow,
            shadowOffset: { width: 6, height: 6 },
            shadowOpacity: 1,
            shadowRadius: 0,
            elevation: 6,
            transform: [{ scale: scaleAnim }],
          }}
        >
          {/* Top accent bar */}
          <View style={{ height: 4, backgroundColor: t.accent }} />

          {/* Icon */}
          <View
            style={{
              alignItems: 'center',
              paddingTop: sp.xl + 8,
              paddingBottom: sp.sm,
            }}
          >
            <View
              style={{
                width: 72,
                height: 72,
                backgroundColor: t.surfaceHigh,
                borderWidth: 2,
                borderColor: t.border,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: t.shadow,
                shadowOffset: { width: 3, height: 3 },
                shadowOpacity: 1,
                shadowRadius: 0,
                elevation: 3,
              }}
            >
              <Syne size={32} style={{ color: t.text }}>{preset.icon}</Syne>
            </View>
          </View>

          {/* Copy */}
          <View style={{ padding: sp.lg, paddingTop: sp.md }}>
            <Syne size={26} style={{ color: t.text, lineHeight: 32, marginBottom: sp.sm }}>
              {title}
            </Syne>
            <Sans size={14} color={t.textSub} style={{ lineHeight: 22, marginBottom: sp.md }}>
              {body}
            </Sans>

            {/* Benefit chip */}
            {!settingsMode && (
              <View
                style={{
                  backgroundColor: t.surfaceHigh,
                  borderWidth: 1,
                  borderColor: t.border,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  marginBottom: sp.lg,
                  alignSelf: 'flex-start',
                }}
              >
                <Sans size={11} weight="700" color={t.accent}>
                  {preset.benefit}
                </Sans>
              </View>
            )}
          </View>

          {/* Actions */}
          <View
            style={{
              flexDirection: 'row',
              borderTopWidth: 2,
              borderTopColor: t.border,
            }}
          >
            <Pressable
              onPress={onDeny}
              style={{
                flex: 1,
                paddingVertical: 16,
                alignItems: 'center',
                borderRightWidth: 2,
                borderRightColor: t.border,
                backgroundColor: t.surface,
              }}
            >
              <Sans size={14} weight="700" color={t.textMute}>Not Now</Sans>
            </Pressable>
            <Pressable
              onPress={handleAllow}
              style={{
                flex: 1,
                paddingVertical: 16,
                alignItems: 'center',
                backgroundColor: t.text,
              }}
            >
              <Sans size={14} weight="700" color={t.bg}>
                {settingsMode ? 'Open Settings' : preset.allowLabel}
              </Sans>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
