import React from 'react';
import { View, Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Header } from '../components/Header';
import { sp } from '../theme/tokens';

export function GlobalActivityScreen({ navigation }: any) {
  const { t } = useTheme();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title="Global Map" onBack={() => navigation.goBack()} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: sp.xl }}>
        <Text style={{ fontSize: 60, marginBottom: sp.lg }}>🌍</Text>
        <Text style={{ color: t.text, fontFamily: 'Syne_700Bold', fontSize: 24, textAlign: 'center', marginBottom: sp.sm }}>
          Interactive Map
        </Text>
        <Text style={{ color: t.textDim, fontFamily: 'DMSans_500Medium', fontSize: 16, textAlign: 'center' }}>
          Map engine is pending Native Module linking. Please return to the Search tab.
        </Text>
      </View>
    </View>
  );
}
