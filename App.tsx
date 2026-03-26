import React, { useRef, useState } from 'react';
import { StatusBar, UIManager, Platform } from 'react-native';

if (Platform.OS === 'android') {
  if (UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }
}
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { OnboardingScreen } from './src/screens/onboarding/OnboardingScreen';
import { DevTrigger } from './src/components/dev/DevTrigger';
import { navigationRef, devControls } from './src/navigation/navigationRef';
import { DevLogger } from './src/components/dev/DevLogger';
import { useAppStore } from './src/store/appStore';

function getActiveRouteName(state: any): string {
  if (!state) return 'Unknown';
  const route = state.routes[state.index];
  if (route.state) return getActiveRouteName(route.state);
  return route.name;
}

function AppContent() {
  const { t, theme } = useTheme();
  const [readyOverride, setReadyOverride] = useState(false);
  const onboardingComplete = useAppStore((s) => s.onboardingComplete);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const ready = readyOverride || onboardingComplete;
  const prevRoute = useRef('');
  
  if (__DEV__) {
    devControls.setReady = (value: boolean) => {
      setReadyOverride(value);
      setOnboardingComplete(value);
    };
  }

  if (!ready) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
        <OnboardingScreen onDone={(data) => completeOnboarding(data)} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
      <NavigationContainer
        ref={navigationRef}
        onStateChange={(state) => {
          const current = getActiveRouteName(state);
          if (current !== prevRoute.current) {
            DevLogger.logNavigation(prevRoute.current || 'Init', current);
            prevRoute.current = current;
          }
        }}
      >
        <AppNavigator />
      </NavigationContainer>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <DevTrigger>
          <AppContent />
        </DevTrigger>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
