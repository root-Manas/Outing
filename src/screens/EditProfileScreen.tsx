import React, { useState } from 'react';
import { View, ScrollView, TextInput, Pressable, Text, Image, ActivityIndicator } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { NeoBtn } from '../components/NeoBtn';
import { sp } from '../theme/tokens';
import { useActivityCatalog } from '../services/activityService';
import { ActivityBubblePicker } from '../components/ActivityBubblePicker';
import { useAppStore } from '../store/appStore';
import { Validation } from '../services/validation';
import { saveProfileEdits } from '../services/profileService';
import { CustomPrompt } from '../components/CustomPrompt';
import { launchImageLibrary } from 'react-native-image-picker';
import { discardQueuedAvatar, enqueuePendingUpload, uploadMedia } from '../services/uploadService';
import { checkMediaPermissionSilent, requestMediaPermissionOS } from '../services/permissionService';
import { PermissionGate } from '../components/PermissionGate';

export function EditProfileScreen({ navigation }: any) {
  const activityCatalog = useActivityCatalog();
  const { t, theme } = useTheme();
  const profile = useAppStore((s) => s.getProfile());
  const sessionUserId = useAppStore((s) => s.session?.user?.id || '');
  const sessionEmail = useAppStore((s) => s.session?.user?.email || '');
  const shouldShowPermissionPrompt = useAppStore((s) => s.shouldShowPermissionPrompt);
  const setPermissionGranted = useAppStore((s) => s.setPermissionGranted);
  const setPermissionDenied = useAppStore((s) => s.setPermissionDenied);
  const [mediaGateVisible, setMediaGateVisible] = useState(false);
  const [mediaGateSettings, setMediaGateSettings] = useState(false);

  const [form, setForm] = useState({
    name: profile.name,
    email: profile.email || sessionEmail,
    avatarUrl: profile.avatarUrl || '',
    mobile: profile.mobile || '',
    age: profile.age ? String(profile.age) : '',
    gender: profile.gender || 'other',
    city: profile.city,
    bio: profile.bio || '',
    activities: profile.activities || [],
  });

  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string; success?: boolean }>({
    visible: false,
    title: '',
    message: '',
  });
  const [activityPickerVisible, setActivityPickerVisible] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const getCropPicker = () => {
    try {
      return require('react-native-image-crop-picker').default;
    } catch {
      return null;
    }
  };

  const toggleAct = (id: string) => {
    setForm((p) => ({
      ...p,
      activities: p.activities.includes(id) ? p.activities.filter((x) => x !== id) : [...p.activities, id],
    }));
  };

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    if (!form.name.trim()) {
      setPrompt({ visible: true, title: 'Name required', message: 'Please enter your name.' });
      return;
    }

    const invalid = [Validation.name(form.name), Validation.city(form.city),
      Validation.age(form.age)].find(result => !result.isValid);
    if (invalid) {
      setPrompt({ visible: true, title: 'Check profile details', message: invalid.error || 'Check your entries.' });
      return;
    }
    setSaving(true);
    const [firstName, ...rest] = form.name.trim().split(/\s+/);
    const saved = await saveProfileEdits(sessionUserId, {
      firstName,
      lastName: rest.join(' '),
      name: form.name.trim(),
      mobile: form.mobile.trim(),
      age: form.age ? Number(form.age) : undefined,
      gender: form.gender,
      initials: form.name
        .trim()
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2),
      city: form.city.trim(),
      bio: form.bio.trim(),
      activities: form.activities,
    });

    setSaving(false);
    if (!saved) {
      setPrompt({ visible: true, title: 'Save failed', message: 'Your changes could not be saved. Please try again.' });
      return;
    }
    setPrompt({
      visible: true,
      title: 'Profile Updated',
      message: 'Your profile changes have been saved.',
      success: true,
    });
  };

  const pickAvatar = async () => {
    const currentStatus = await checkMediaPermissionSilent();
    if (currentStatus === 'granted') {
      setPermissionGranted('media');
      await doPickAvatar();
      return;
    }
    if (shouldShowPermissionPrompt('media')) {
      setMediaGateSettings(false);
      setMediaGateVisible(true);
      return;
    }
    const result = await requestMediaPermissionOS();
    if (result === 'granted') {
      setPermissionGranted('media');
      await doPickAvatar();
    } else {
      setPrompt({ visible: true, title: 'Permission needed', message: 'Please allow media access to update your profile image.' });
    }
  };

  const handleMediaGateAllow = async () => {
    setMediaGateVisible(false);
    const result = await requestMediaPermissionOS();
    if (result === 'granted') {
      setPermissionGranted('media');
      await doPickAvatar();
    } else if (result === 'blocked') {
      setPermissionDenied('media');
      setMediaGateSettings(true);
      setMediaGateVisible(true);
    } else {
      setPermissionDenied('media');
    }
  };

  const handleMediaGateDeny = () => {
    setMediaGateVisible(false);
    setPermissionDenied('media');
  };

  const doPickAvatar = async () => {
    const CropPicker = getCropPicker();
    let uri = '';
    let fileName = '';
    let mimeType = 'image/jpeg';
    if (CropPicker) {
      try {
        const cropped: any = await CropPicker.openPicker({
          mediaType: 'photo',
          cropping: true,
          width: 1024,
          height: 1024,
          cropperCircleOverlay: false,
          compressImageQuality: 0.85,
        });
        uri = cropped?.path ? (cropped.path.startsWith('file://') ? cropped.path : `file://${cropped.path}`) : '';
        fileName = cropped?.filename || cropped?.path?.split('/').pop() || '';
        mimeType = cropped?.mime || 'image/jpeg';
      } catch (error: any) {
        if (error?.code !== 'E_PICKER_CANCELLED') {
          setPrompt({ visible: true, title: 'Upload failed', message: 'Unable to open image editor right now.' });
        }
        return;
      }
    } else {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        maxWidth: 1024,
        maxHeight: 1024,
        assetRepresentationMode: 'compatible',
        quality: 0.8,
        includeBase64: false,
      });
      if (result.didCancel || !result.assets || result.assets.length === 0) return;
      uri = result.assets[0]?.uri || '';
      fileName = result.assets[0]?.fileName || '';
      mimeType = result.assets[0]?.type || 'image/jpeg';
    }
    if (!uri) return;

    setUploadingAvatar(true);
    try {
      await discardQueuedAvatar(sessionUserId);
    } catch {
      setUploadingAvatar(false);
      setPrompt({ visible: true, title: 'Upload unavailable', message: 'Please try updating your photo again.' });
      return;
    }
    const upload = await uploadMedia(uri, undefined, 'avatars', {
      userId: sessionUserId,
      fileName,
      mimeType,
    });
    if (!upload.success || !upload.url) {
      if (__DEV__ && upload.debugError) {
        console.warn('Avatar upload debug:', upload.debugError);
      }
      if (sessionUserId && upload.code !== 'SESSION_EXPIRED') {
        try {
          await enqueuePendingUpload({
            target: 'avatar',
            userId: sessionUserId,
            uri,
            fileName,
            mimeType,
          });
        } catch {
          setPrompt({ visible: true, title: 'Upload failed', message: 'Your photo could not be queued. Please try again.' });
          setUploadingAvatar(false);
          return;
        }
        setUploadingAvatar(false);
        setPrompt({
          visible: true,
          title: 'Upload queued',
          message: 'Avatar upload will retry automatically when the connection/service is healthy.',
        });
        return;
      }
      setUploadingAvatar(false);
      setPrompt({ visible: true, title: 'Upload failed', message: upload.error || 'Unable to upload your profile image. Please try again.' });
      return;
    }

    // Persist avatar immediately so it survives navigation/restart even before tapping Save.
    const saved = await saveProfileEdits(sessionUserId, { avatarUrl: upload.url });
    setUploadingAvatar(false);
    if (!saved) {
      try {
        await enqueuePendingUpload({ target: 'avatar', userId: sessionUserId, uri, uploadedUrl: upload.url });
        setPrompt({ visible: true, title: 'Photo uploaded', message: 'Your profile will update when the connection is restored.' });
      } catch {
        setPrompt({ visible: true, title: 'Save failed', message: 'Your profile photo could not be updated. Please try again.' });
      }
      return;
    }
    setForm((prev) => ({ ...prev, avatarUrl: upload.url }));
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="Edit Profile" showNotification={false} />
      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}>
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>PROFILE PHOTO</Syne>
        <View style={{ marginBottom: sp.lg, alignItems: 'center' }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, overflow: 'hidden', borderWidth: 2, borderColor: t.border, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }}>
            {form.avatarUrl ? (
              <Image source={{ uri: form.avatarUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Syne size={24} style={{ color: t.text }}>
                {form.name.trim().split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() || 'ME'}
              </Syne>
            )}
            {uploadingAvatar ? (
              <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: t.overlay, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="small" color={theme === 'dark' ? t.text : t.inv} />
              </View>
            ) : null}
          </View>
          <Pressable
            onPress={() => { void pickAvatar(); }}
            style={{ marginTop: 10, borderWidth: 2, borderColor: t.border, paddingVertical: 8, paddingHorizontal: 14 }}
            disabled={uploadingAvatar}
          >
            <Sans size={12} weight="700" color={t.text}>{uploadingAvatar ? 'Uploading...' : 'Change Avatar'}</Sans>
          </Pressable>
        </View>

        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>BASIC INFO</Syne>
        <View style={{ marginBottom: sp.lg }}>
          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>NAME</Sans>
          <TextInput
            value={form.name}
            onChangeText={(name) => setForm((p) => ({ ...p, name }))}
            placeholder="Your Name"
            placeholderTextColor={t.textDim}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 15, marginBottom: 12 }}
          />

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>CITY</Sans>
          <TextInput
            value={form.city}
            onChangeText={(city) => setForm((p) => ({ ...p, city }))}
            placeholder="Your City"
            placeholderTextColor={t.textDim}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 15, marginBottom: 12 }}
          />

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>EMAIL</Sans>
          <TextInput
            value={form.email}
            editable={false}
            selectTextOnFocus={false}
            placeholder="you@example.com"
            placeholderTextColor={t.textDim}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.textDim, fontFamily: 'DMSans_500Medium', fontSize: 15, marginBottom: 12 }}
          />

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>PHONE</Sans>
          <TextInput
            value={form.mobile}
            onChangeText={(mobile) => setForm((p) => ({ ...p, mobile: mobile.replace(/\D/g, '') }))}
            placeholder="9876543210"
            keyboardType="phone-pad"
            placeholderTextColor={t.textDim}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 15, marginBottom: 12 }}
          />

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>AGE</Sans>
          <TextInput
            value={form.age}
            onChangeText={(age) => setForm((p) => ({ ...p, age: age.replace(/\D/g, '').slice(0, 3) }))}
            placeholder="24"
            keyboardType="number-pad"
            placeholderTextColor={t.textDim}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 15, marginBottom: 12 }}
          />

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>GENDER</Sans>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {['male', 'female', 'other'].map((value) => (
              <Pressable
                key={value}
                onPress={() => setForm((p) => ({ ...p, gender: value }))}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  backgroundColor: form.gender === value ? t.text : t.surface,
                  borderWidth: 2,
                  borderColor: t.border,
                }}
              >
                <Sans size={12} weight="700" color={form.gender === value ? t.bg : t.text}>
                  {value.charAt(0).toUpperCase() + value.slice(1)}
                </Sans>
              </Pressable>
            ))}
          </View>

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>BIO</Sans>
          <TextInput
            value={form.bio}
            onChangeText={(bio) => setForm((p) => ({ ...p, bio: bio.slice(0, 160) }))}
            placeholder="Tell us about yourself..."
            placeholderTextColor={t.textDim}
            multiline
            maxLength={160}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 14, minHeight: 80, textAlignVertical: 'top' }}
          />
        </View>

        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>ACTIVITIES</Syne>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {form.activities.slice(0, 8).map((id) => {
            const a = activityCatalog.find((act) => act.id === id);
            return a ? (
              <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: t.text }}>
                <Text style={{ fontSize: 12 }}>{a.emoji}</Text>
                <Sans size={10} weight="700" color={t.bg}>{a.label}</Sans>
              </View>
            ) : null;
          })}
          {form.activities.length > 8 && (
            <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}>
              <Sans size={10} weight="600" color={t.textDim}>+{form.activities.length - 8} more</Sans>
            </View>
          )}
        </View>
        <Pressable
          onPress={() => setActivityPickerVisible(true)}
          style={{ borderWidth: 2, borderColor: t.border, paddingVertical: 12, alignItems: 'center', marginBottom: sp.xl }}
        >
          <Sans size={13} weight="600" color={t.text}>Manage Activities ({form.activities.length})</Sans>
        </Pressable>

        <ActivityBubblePicker
          modal
          visible={activityPickerVisible}
          onClose={() => setActivityPickerVisible(false)}
          selected={form.activities}
          onToggle={toggleAct}
          title="Your Activities"
          showAddCustom
        />

        <NeoBtn full disabled={saving || uploadingAvatar} onPress={save}>{saving ? 'Saving...' : 'Save Changes'}</NeoBtn>
      </ScrollView>

      <CustomPrompt
        visible={prompt.visible}
        title={prompt.title}
        message={prompt.message}
        primaryAction="OK"
        onPrimary={() => {
          setPrompt((p) => ({ ...p, visible: false }));
          if (prompt.success) navigation.goBack();
        }}
        onClose={() => setPrompt((p) => ({ ...p, visible: false }))}
      />

      <PermissionGate
        visible={mediaGateVisible}
        type="media"
        settingsMode={mediaGateSettings}
        onAllow={handleMediaGateAllow}
        onDeny={handleMediaGateDeny}
      />
    </View>
  );
}

