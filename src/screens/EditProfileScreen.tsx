import React, { useState } from 'react';
import { View, ScrollView, TextInput, Pressable, Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Header } from '../components/Header';
import { Syne, Sans } from '../components/Wordmark';
import { NeoBtn } from '../components/NeoBtn';
import { sp } from '../theme/tokens';
import { ACTIVITIES } from '../data/mock';
import { useAppStore } from '../store/appStore';
import { CustomPrompt } from '../components/CustomPrompt';

export function EditProfileScreen({ navigation }: any) {
  const { t } = useTheme();
  const profile = useAppStore((s) => s.getProfile());
  const updateProfile = useAppStore((s) => s.updateProfile);

  const [form, setForm] = useState({
    name: profile.name,
    city: profile.city,
    bio: profile.bio || '',
    activities: profile.activities || [],
  });

  const [prompt, setPrompt] = useState<{ visible: boolean; title: string; message: string; success?: boolean }>({
    visible: false,
    title: '',
    message: '',
  });

  const toggleAct = (id: string) => {
    setForm((p) => ({
      ...p,
      activities: p.activities.includes(id) ? p.activities.filter((x) => x !== id) : [...p.activities, id],
    }));
  };

  const save = () => {
    if (!form.name.trim()) {
      setPrompt({ visible: true, title: 'Name required', message: 'Please enter your name.' });
      return;
    }

    updateProfile({
      name: form.name.trim(),
      initials: form.name
        .trim()
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2),
      city: form.city.trim() || 'Pune',
      bio: form.bio.trim(),
      activities: form.activities,
    });

    setPrompt({
      visible: true,
      title: 'Profile Updated',
      message: 'Your profile changes have been saved.',
      success: true,
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header back onBack={() => navigation.goBack()} title="Edit Profile" showNotification={false} />
      <ScrollView contentContainerStyle={{ padding: sp.lg, paddingBottom: 120 }}>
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
        <View style={{ borderWidth: 2, borderColor: t.border, flexDirection: 'row', flexWrap: 'wrap', marginBottom: sp.xl }}>
          {ACTIVITIES.map((a, i) => {
            const sel = form.activities.includes(a.id);
            return (
              <Pressable
                key={a.id}
                onPress={() => toggleAct(a.id)}
                style={{ width: '25%', paddingVertical: 12, alignItems: 'center', backgroundColor: sel ? t.text : t.surface, borderRightWidth: i % 4 !== 3 ? 1 : 0, borderBottomWidth: i < 8 ? 1 : 0, borderColor: t.border }}
              >
                <Text style={{ fontSize: 20, marginBottom: 2 }}>{a.emoji}</Text>
                <Sans size={9} weight="700" color={sel ? t.bg : t.textSub}>{a.label}</Sans>
              </Pressable>
            );
          })}
        </View>

        <NeoBtn full onPress={save}>Save Changes</NeoBtn>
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
    </View>
  );
}
