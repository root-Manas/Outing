import { LoadingPlaceholder } from '../../components/LoadingPlaceholder.tsx';
import React, { useRef, useState } from 'react';
import { View, ScrollView, TextInput, Pressable, Text, Image } from 'react-native';
import { useTheme } from '../../theme/ThemeContext.tsx';
import { Header } from '../../components/Header.tsx';
import { Syne, Sans } from '../../components/Wordmark.tsx';
import { NeoBtn } from '../../components/NeoBtn.tsx';
import { sp } from '../../theme/tokens.ts';
import { useActivityCatalog } from '../../features/activities/activityService.ts';
import { ActivityBubblePicker } from '../../components/ActivityBubblePicker.tsx';
import { useAppStore } from '../../store/appStore.ts';
import { Validation } from '../../lib/validation.ts';
import { writeProfileEdits } from '../../features/people/profileService.ts';
import { CustomPrompt } from '../../components/CustomPrompt.tsx';
import { launchImageLibrary } from 'react-native-image-picker';
import { initials as toInitials } from '../../lib/format';
import { discardQueuedAvatar, uploadMedia } from '../../features/media/uploadService.ts';

export function EditProfileScreen({ navigation }: any) {
  const owner = useAppStore(s => s.session?.user?.id);
  return owner ? <ProfileEditor key={owner} navigation={navigation} sessionUserId={owner}/> : null;
}

function ProfileEditor({navigation, sessionUserId}: {navigation: any; sessionUserId: string}) {
  const activityCatalog = useActivityCatalog();
  const { t } = useTheme();
  const profile = useAppStore((s) => s.getProfile());
  const [photo, setPhoto] = useState<{uri: string; fileName?: string; mimeType?: string; uploadedUrl?: string} | null>(null);
  const submitting = useRef(false);
  const [form, setForm] = useState({
    name: profile.name,
    username: profile.username || '',
    avatarUrl: profile.avatarUrl || '',
    city: profile.city,
    bio: profile.bio || '',
    activities: profile.activities || [],
  });

  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string }>({
    visible: false,
    title: '',
    message: '',
  });
  const [activityPickerVisible, setActivityPickerVisible] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const toggleAct = (id: string) => {
    setForm((p) => ({
      ...p,
      activities: p.activities.includes(id) ? p.activities.filter((x) => x !== id) : [...p.activities, id],
    }));
  };

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (submitting.current) return;
    const invalid = Validation.name(form.name).error || Validation.city(form.city).error ||
      (!/^[a-z0-9_]{3,20}$/.test(form.username) && 'Use 3�20 lowercase letters, numbers or underscores for your username.');
    if (invalid) {
      setPrompt({visible: true, title: 'Check profile details', message: invalid});
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      let avatarUrl = photo?.uploadedUrl;
      if (photo && !avatarUrl) {
        setUploadingAvatar(true);
        await discardQueuedAvatar(sessionUserId);
        const upload = await uploadMedia(photo.uri, undefined, 'avatars', {userId: sessionUserId, fileName: photo.fileName, mimeType: photo.mimeType});
        if (!upload.success || !upload.url) throw new Error(upload.error || 'Could not upload your photo. Try again.');
        avatarUrl = upload.url;
        setPhoto({...photo, uploadedUrl: avatarUrl});
        setUploadingAvatar(false);
      }
      const name = form.name.trim();
      const [firstName, ...rest] = name.split(/\s+/);
      const error = await writeProfileEdits(sessionUserId, {
        name, firstName, lastName: rest.join(' '), username: form.username, initials: toInitials(name),
        city: form.city.trim(), bio: form.bio.trim(), activities: form.activities, ...(avatarUrl ? {avatarUrl} : {}),
      });
      if (error) throw new Error(error);
      if (useAppStore.getState().session?.user.id === sessionUserId) navigation.goBack();
    } catch (error) {
      setPrompt({visible: true, title: 'Could not save profile', message: error instanceof Error ? error.message : 'Please try again.'});
    } finally {
      submitting.current = false;
      setUploadingAvatar(false);
      setSaving(false);
    }
  };

  const pickAvatar = async () => {
    try {
      const result = await launchImageLibrary({mediaType: 'photo', selectionLimit: 1, maxWidth: 1024, maxHeight: 1024,
        assetRepresentationMode: 'compatible', quality: 0.8, includeBase64: false});
      if (result.errorCode) throw new Error('Could not open the photo picker.');
      const asset = result.assets?.[0];
      if (!result.didCancel && asset?.uri) setPhoto({uri: asset.uri, fileName: asset.fileName, mimeType: asset.type});
    } catch {
      setPrompt({visible: true, title: 'Photo unavailable', message: 'Could not open your photo. Try again.'});
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="Edit Profile" showNotification={false} />
      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}>
        <Syne size={13} style={{ color: t.textMute, letterSpacing: 1.5, marginBottom: 8 }}>PROFILE PHOTO</Syne>
        <View style={{ marginBottom: sp.lg, alignItems: 'center' }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, overflow: 'hidden', borderWidth: 2, borderColor: t.border, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }}>
            {photo?.uri || form.avatarUrl ? (
              <Image source={{ uri: photo?.uri || form.avatarUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Syne size={24} style={{ color: t.text }}>
                {toInitials(form.name, 'ME')}
              </Syne>
            )}
            {uploadingAvatar ? (
              <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: t.overlay, alignItems: 'center', justifyContent: 'center' }}>
                <LoadingPlaceholder compact label="Uploading photo" />
              </View>
            ) : null}
          </View>
          <Pressable
            onPress={() => { void pickAvatar(); }}
            style={{ marginTop: 10, borderWidth: 2, borderBottomWidth: 3.5, borderRadius: 8, borderColor: t.borderHi, backgroundColor: t.surface, paddingVertical: 8, paddingHorizontal: 14 }}
            disabled={saving}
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
            style={{ backgroundColor: t.surface, borderWidth: 2, borderRadius: 12, borderColor: t.borderHi, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 15, marginBottom: 12 }}
          />

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>CITY</Sans>
          <TextInput
            value={form.city}
            onChangeText={(city) => setForm((p) => ({ ...p, city }))}
            placeholder="Your City"
            placeholderTextColor={t.textDim}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderRadius: 12, borderColor: t.borderHi, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 15, marginBottom: 12 }}
          />

          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>USERNAME</Sans>
          <TextInput accessibilityLabel="Username" value={form.username} onChangeText={value => setForm(p => ({...p, username: value.toLowerCase()}))}
            maxLength={20} autoCapitalize="none" autoCorrect={false} style={{color: t.text, padding: sp.md, marginBottom: 12,
              backgroundColor: t.surface, borderColor: t.borderHi, borderWidth: 2, borderRadius: 12}} />
          <Sans size={11} color={t.textDim} style={{ marginBottom: 6 }}>BIO</Sans>
          <TextInput
            value={form.bio}
            onChangeText={(bio) => setForm((p) => ({ ...p, bio: bio.slice(0, 160) }))}
            placeholder="Tell us about yourself..."
            placeholderTextColor={t.textDim}
            multiline
            maxLength={160}
            style={{ backgroundColor: t.surface, borderWidth: 2, borderRadius: 12, borderColor: t.borderHi, padding: sp.md, color: t.text, fontFamily: 'DMSans_500Medium', fontSize: 14, minHeight: 80, textAlignVertical: 'top' }}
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
          style={{ borderWidth: 2, borderBottomWidth: 3.5, borderRadius: 10, borderColor: t.borderHi, backgroundColor: t.surface, paddingVertical: 12, alignItems: 'center', marginBottom: sp.xl }}
        >
          <Sans size={13} weight="700" color={t.text}>Manage Activities ({form.activities.length})</Sans>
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
        }}
        onClose={() => setPrompt((p) => ({ ...p, visible: false }))}
      />


    </View>
  );
}
