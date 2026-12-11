import React from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';

export function SplashScreen() {
  const { t, theme } = useTheme();
  return (
    <View style={[styles.stage, { backgroundColor: t.bg }]}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
      <Text accessibilityLabel="Outing" style={[styles.wordmark, { color: t.text }]}>
        Outing<Text style={{ color: t.accent }}>.</Text>
      </Text>
      <View style={[styles.rule, { backgroundColor: t.borderHi }]} />
      <Text style={[styles.tagline, { color: t.text }]}>Real plans, real people. Meet up nearby.</Text>
      <Text style={[styles.footer, { color: t.textMute }]}>Free to join · Community-first</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  wordmark: { fontFamily: 'Syne_0', fontSize: 54, fontWeight: '800', letterSpacing: -3 },
  rule: { width: 56, height: 2, marginTop: 18, marginBottom: 16 },
  tagline: { fontFamily: 'DMSans_1', fontSize: 16, textAlign: 'center', paddingHorizontal: 24 },
  footer: { position: 'absolute', bottom: 48, fontFamily: 'DMSans_0', fontSize: 12 },
});
