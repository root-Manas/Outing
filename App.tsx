import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { StatusBar, View, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { OnboardingScreen } from './src/screens/onboarding/OnboardingScreen';
import { DevTrigger } from './src/components/dev/DevTrigger';
import { navigationRef, devControls } from './src/navigation/navigationRef';
import { DevLogger } from './src/components/dev/DevLogger';
import { useAppStore } from './src/store/appStore';
import { supabase } from './src/services/supabaseClient';
import { flushPendingUploads } from './src/services/uploadService';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { ErrorToast } from './src/components/ui/ErrorToast';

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
  const refreshSession = useAppStore((s) => s.refreshSession);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const sessionUserId = useAppStore((s) => s.session?.user?.id || null);
  const ready = readyOverride || onboardingComplete;
  const prevRoute = useRef('');

  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    try {
      const unsub = useAppStore.persist.onFinishHydration(() => setHydrated(true));
      
      const timer = setTimeout(() => {
        setHydrated(true);
      }, 3000);

      if (useAppStore.persist.hasHydrated()) {
        setHydrated(true);
        clearTimeout(timer);
      }
      
      return () => {
        unsub();
        clearTimeout(timer);
      };
    } catch (e: any) {
      console.error('Hydration Error:', e);
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void refreshSession();
  }, [hydrated, refreshSession]);

  useEffect(() => {
    if (!hydrated) return;
    const auth = supabase.auth as any;
    const { data: sub } = auth.onAuthStateChange(() => {
      void refreshSession();
    });
    return () => {
      sub?.subscription?.unsubscribe?.();
    };
  }, [hydrated, refreshSession]);

  useEffect(() => {
    if (!hydrated || !sessionUserId) return;
    void flushPendingUploads({
      currentUserId: sessionUserId,
      onAvatarUploaded: async (url) => {
        updateProfile({ avatarUrl: url });
      },
    });
    const timer = setInterval(() => {
      void flushPendingUploads({
        currentUserId: sessionUserId,
        onAvatarUploaded: async (url) => {
          updateProfile({ avatarUrl: url });
        },
      });
    }, 60_000);
    return () => clearInterval(timer);
  }, [hydrated, sessionUserId, updateProfile]);
  
  if (__DEV__) {
    devControls.setReady = (value: boolean) => {
      setReadyOverride(value);
      setOnboardingComplete(value);
    };
  }

  if (!hydrated) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="small" color={t.text} />
      </View>
    );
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
        <ErrorBoundary>
        <DevTrigger>
          <AppContent />
          <ErrorToast />
        </DevTrigger>
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
