import { watchIncomingNavigation, type IncomingTarget } from './src/features/notifications/incomingNavigation.ts';
import { notificationDestination } from './src/features/notifications/notificationService.ts';
import 'react-native-url-polyfill/auto';
import React, { useEffect, useRef, useState } from 'react';
import { StatusBar, View, Text, Button } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext.tsx';
import { AppNavigator } from './src/app/AppNavigator.tsx';
import { navigationRef, devControls } from './src/app/navigationRef.ts';
import { DevLogger } from './src/dev/DevLogger.ts';
import { useAppStore } from './src/store/appStore.ts';
import { supabaseConfigError } from './src/lib/supabaseClient.ts';
import { startForegroundSync } from './src/features/session/foregroundSync.ts';
import { watchAppSession } from './src/features/auth/appSession.ts';
import { ErrorBoundary } from './src/components/ErrorBoundary.tsx';
import { ErrorToast } from './src/components/ErrorToast.tsx';
import { InAppAlertHost } from './src/components/AppDialog.tsx';
import { SplashScreen } from './src/components/SplashScreen.tsx';
import { LoadingPlaceholder } from './src/components/LoadingPlaceholder.tsx';
import { installGlobalErrorHandlers } from './src/features/session/telemetryService.ts';
import { APP_ENV } from '@env';

const isProductionRuntime = !__DEV__ || APP_ENV === 'production';

function getActiveRouteName(state: any): string {
  if (!state) return 'Unknown';
  const route = state.routes[state.index];
  if (route.state) return getActiveRouteName(route.state);
  return route.name;
}

function AppContent() {
  const { t, theme } = useTheme();
  const onboardingComplete = useAppStore((s) => s.onboardingComplete);
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const [restoreStatus, setRestoreStatus] = useState<'checking' | 'signedIn' | 'signedOut' | 'unavailable'>('checking');
  const [retry, setRetry] = useState(0);
  const sessionUserId = useAppStore((s) => s.session?.user?.id || null);
  const ready = onboardingComplete;
  const prevRoute = useRef('');
  const [pendingTarget, setPendingTarget] = useState<IncomingTarget | null>(null);
  const [navReady, setNavReady] = useState(false);
  useEffect(() => watchIncomingNavigation(setPendingTarget), []);
  useEffect(() => {
    if (!ready || restoreStatus !== 'signedIn') { setNavReady(false); return; }
    if (!sessionUserId || !pendingTarget || !navReady || !navigationRef.isReady()) return;
    if (pendingTarget.kind === 'inbox') {
      let active = true;
      const open = async () => {
        const destination = pendingTarget.id ? await notificationDestination(sessionUserId, pendingTarget.id) : null;
        if (!active || useAppStore.getState().session?.user.id !== sessionUserId || !navigationRef.isReady()) return;
        navigationRef.dispatch({ type: 'NAVIGATE', payload: destination || { name: 'Notifications' } });
        setPendingTarget(null);
      };
      void open();
      return () => { active = false; };
    }
    const { kind, id } = pendingTarget;
    if (kind === 'post' || kind === 'outing' || kind === 'group') {
      navigationRef.dispatch({ type: 'NAVIGATE', payload: { name: 'SharedItem', params: { kind, id: Number(id) } } });
    }
    if (kind === 'profile') navigationRef.dispatch({ type: 'NAVIGATE', payload: { name: 'UserDetails', params: { userUid: id } } });
    setPendingTarget(null);
  }, [pendingTarget, navReady, ready, restoreStatus, sessionUserId]);


  const [hydrated, setHydrated] = useState(false);
  const [storageDelayed, setStorageDelayed] = useState(false);
  const [hydrationAttempt, setHydrationAttempt] = useState(0);
  const [showLaunchSplash, setShowLaunchSplash] = useState(true);
  useEffect(() => {
    installGlobalErrorHandlers();
    const timer = setTimeout(() => setShowLaunchSplash(false), 2000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const finish = () => { setHydrated(true); setStorageDelayed(false); };
    const unsub = useAppStore.persist.onFinishHydration(finish);
    const timer = setTimeout(() => setStorageDelayed(!useAppStore.persist.hasHydrated()), 5000);
    if (useAppStore.persist.hasHydrated()) finish();
    else if (hydrationAttempt > 0) void useAppStore.persist.rehydrate();
    return () => { unsub(); clearTimeout(timer); };
  }, [hydrationAttempt]);

  useEffect(() => {
    if (!hydrated) return;
    return watchAppSession(setRestoreStatus);
  }, [hydrated, retry]);

  useEffect(() => {
    if (restoreStatus !== 'signedIn' || !sessionUserId || !ready) return;
    void useAppStore.getState().syncBackendData();
    return startForegroundSync(sessionUserId);
  }, [ready, restoreStatus, sessionUserId]);
  if (__DEV__) {
    devControls.setReady = (value: boolean) => {
      setOnboardingComplete(value);
    };
  }


  let content: React.ReactNode;
  if (showLaunchSplash) {
    content = <SplashScreen />;
  } else if (!hydrated && storageDelayed) {
    content = (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: t.text }}>Your saved app data could not be loaded.</Text>
        <Button title="Retry" onPress={() => { setStorageDelayed(false); setHydrationAttempt(value => value + 1); }} />
      </SafeAreaView>
    );
  } else if (restoreStatus === 'unavailable') {
    content = (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: t.text }}>We couldn't check your session. Check your connection and try again.</Text>
        <Button title="Retry" onPress={() => { setRestoreStatus('checking'); setRetry(value => value + 1); }} />
      </SafeAreaView>
    );
  } else if (!hydrated || restoreStatus === 'checking') {
    content = (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', paddingHorizontal: 24 }}>
        <LoadingPlaceholder label="Loading Outing" />
      </SafeAreaView>
    );
  } else if (!ready || (restoreStatus !== 'signedIn' && isProductionRuntime)) {
    const { OnboardingScreen } = require('./src/pages/onboarding/OnboardingScreen.tsx');
    content = (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
        <OnboardingScreen key={sessionUserId ?? 'guest'} />
      </SafeAreaView>
    );
  } else {
    content = (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
        <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
        <NavigationContainer
          ref={navigationRef}
          onReady={() => setNavReady(true)}
          onStateChange={(state) => {
            const current = getActiveRouteName(state);
            if (current !== prevRoute.current) {
              if (!isProductionRuntime) {
                DevLogger.logNavigation(prevRoute.current || 'Init', current);
              }
              prevRoute.current = current;
            }
          }}
        >
          <AppNavigator />
        </NavigationContainer>
      </SafeAreaView>
    );
  }

  return content;
}

function StartupConfigError() {
  const { t, theme } = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'bottom']}>
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={t.bg} />
      <View style={{ flex: 1, paddingHorizontal: 20, justifyContent: 'center' }}>
        <Text style={{ color: t.text, fontSize: 22, fontWeight: '700', marginBottom: 12 }}>
          App configuration error
        </Text>
        <Text style={{ color: t.textMute, fontSize: 15, lineHeight: 22 }}>
          {supabaseConfigError || 'Required environment variables are missing.'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  const DevTrigger = isProductionRuntime ? React.Fragment : require('./src/dev/DevTrigger.tsx').DevTrigger;
  const appTree = (
    <ErrorBoundary>
      <AppContent />
      <ErrorToast />
      <InAppAlertHost />
    </ErrorBoundary>
  );

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {supabaseConfigError ? (
          <StartupConfigError />
        ) : (
          isProductionRuntime ? appTree : <DevTrigger>{appTree}</DevTrigger>
        )}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
