import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Modal, Keyboard, Platform, PanResponder } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext.tsx';


const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function BottomTabBar({ state, navigation }: any) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [createOpen, setCreateOpen] = useState(false);
  const afterDismiss = useRef<(() => void) | null>(null);
  const [kbVisible, setKbVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvent, () => setKbVisible(true));
    const s2 = Keyboard.addListener(hideEvent, () => setKbVisible(false));
    return () => { s1.remove(); s2.remove(); };
  }, []);

  if (kbVisible) return null;
  const tabs = [
    { name: 'OutingsTab', label: 'OUTINGS' },
    { name: 'FeedTab', label: 'FEED' },
    { name: 'SearchTab', label: 'SEARCH' },
    { name: 'ChatTab', label: 'CHAT' },
    { name: 'MeTab', label: 'ME' },
  ];

  const closeCreate = () => setCreateOpen(false);
  const activeTabName = tabs[state.index]?.name;
  const feedActions = [
    { label: 'Post', sub: 'Write a post, attach photo or video', run: () => navigation.navigate('FeedTab', { openComposer: true }) },
    { label: 'Story', sub: 'Share a 24-hour photo or video with filters', run: () => navigation.navigate('FeedTab', { openStory: true }) },
  ];

  return (
    <View style={{ position: 'relative', backgroundColor: t.bg }}>
      <Modal visible={createOpen} transparent animationType="none" onRequestClose={closeCreate} onDismiss={() => { const run = afterDismiss.current; afterDismiss.current = null; run?.(); }}>
        <Pressable onPress={closeCreate} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: t.bg,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              borderTopWidth: 2,
              borderTopColor: t.borderHi,
              paddingHorizontal: 18,
              paddingTop: 18,
              paddingBottom: 24 + insets.bottom,
              gap: 10,
            }}
          >
            <Text style={{ fontFamily: 'Syne_0', fontSize: 12, color: t.textMute, letterSpacing: 1, textTransform: 'uppercase' }}>
              Create
            </Text>
            {feedActions.map((action) => (
              <Pressable key={action.label} accessibilityRole="button" onPress={() => {
                if (Platform.OS === 'ios') afterDismiss.current = action.run;
                closeCreate();
                if (Platform.OS !== 'ios') action.run();
              }} style={{ backgroundColor: t.surface, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: t.borderHi, paddingVertical: 14, paddingHorizontal: 14, gap: 2 }}>
                <Text style={{ fontFamily: 'Syne_0', fontSize: 15, color: t.text }}>{action.label}</Text>
                <Text style={{ fontFamily: 'DMSans_400Regular', fontSize: 12, color: t.textMute }}>{action.sub}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {activeTabName === 'FeedTab' ? (
        <Pressable
          accessibilityRole="button" accessibilityLabel="Create"
          onPress={() => setCreateOpen(true)}
          style={{
            position: 'absolute',
            right: 18,
            bottom: 64 + insets.bottom,
            width: 58,
            height: 58,
            borderRadius: 29,
            backgroundColor: t.text,
            borderWidth: 2,
            borderColor: t.bg,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: t.shadow,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 1,
            shadowRadius: 0,
            elevation: 8,
            zIndex: 20,
          }}
        >
          <Text style={{ fontSize: 28, color: t.bg, marginTop: -2 }}>+</Text>
        </Pressable>
      ) : null}

      <View style={{ backgroundColor: t.bg, borderTopWidth: 2, borderTopColor: t.border, flexDirection: 'row', paddingBottom: insets.bottom }}>
        {tabs.map((tab, i) => {
          const isFocused = state.index === i;
          return (
            <Pressable
              key={tab.name}
              onPress={() => navigation.navigate(tab.name)}
              style={{
                flex: 1, paddingTop: 11, paddingBottom: 13,
                borderRightWidth: i < tabs.length - 1 ? 1 : 0,
                borderRightColor: t.border,
                alignItems: 'center', gap: 3,
                backgroundColor: t.bg,
              }}
            >
              <View style={{ width: 18, height: 2, backgroundColor: isFocused ? t.text : 'transparent', marginBottom: 4 }} />
              <Text style={{
                fontFamily: 'Syne_0', fontWeight: '800',
                fontSize: 8, color: isFocused ? t.text : t.textDim,
                letterSpacing: 0.8,
              }}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SwipeTab({ navigation, children }: { navigation: any; children: React.ReactNode }) {
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => {
      if (Keyboard.isVisible() || g.numberActiveTouches !== 1) return false;
      return Math.abs(g.dx) > 14 && Math.abs(g.dx) > 1.5 * Math.abs(g.dy);
    },
    onPanResponderRelease: (_, g) => {
      if ((Math.abs(g.dx) < 32 && Math.abs(g.vx) < 0.35) || Math.abs(g.dx) < 1.3 * Math.abs(g.dy)) return;
      const state = navigation.getState();
      const next = state.routes[state.index + (g.dx < 0 ? 1 : -1)];
      if (next) navigation.navigate(next.name);
    },
  }), [navigation]);
  return <View style={{ flex: 1 }} {...responder.panHandlers}>{children}</View>;
}

function MainTabsScreen() {
  return (
    <Tab.Navigator
      initialRouteName="OutingsTab"
      backBehavior="fullHistory"
      screenLayout={({ navigation, children }) => <SwipeTab navigation={navigation}>{children}</SwipeTab>}
      tabBar={(props) => <BottomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="OutingsTab" getComponent={() => require('../pages/outings/OutingsScreen.tsx').OutingsScreen} />
      <Tab.Screen name="FeedTab" getComponent={() => require('../pages/feed/FeedScreen.tsx').FeedScreen} />
      <Tab.Screen name="SearchTab" getComponent={() => require('../pages/search/SearchOverlayScreen.tsx').SearchOverlayScreen} />
      <Tab.Screen name="ChatTab" getComponent={() => require('../pages/chat/ChatScreen.tsx').ChatScreen} />
      <Tab.Screen name="MeTab" getComponent={() => require('../pages/profile/MeScreen.tsx').MeScreen} />
    </Tab.Navigator>
  );
}
MainTabsScreen.displayName = 'MainTabsScreen';

export function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ 
      headerShown: false, 
      animation: 'none',
      gestureEnabled: true,
      fullScreenGestureEnabled: true,
      gestureDirection: 'horizontal'
    }}>
      <Stack.Screen name="Main" component={MainTabsScreen} />
      <Stack.Screen name="ChatThread" getComponent={() => require('../pages/chat/ChatScreen.tsx').ChatScreen} />
      <Stack.Screen name="SharedItem" getComponent={() => require('../pages/shared/SharedItemScreen.tsx').SharedItemScreen} />
      <Stack.Screen name="GroupDetails" getComponent={() => require('../pages/outings/GroupDetailsScreen.tsx').GroupDetailsScreen} />
      <Stack.Screen name="OutingDetails" getComponent={() => require('../pages/outings/OutingDetailsScreen.tsx').OutingDetailsScreen} />
      <Stack.Screen name="Report" getComponent={() => require('../pages/report/ReportScreen.tsx').ReportScreen} />
      <Stack.Screen name="PostDetails" getComponent={() => require('../pages/feed/PostDetailsScreen.tsx').PostDetailsScreen} />
      <Stack.Screen name="UserDetails" getComponent={() => require('../pages/profile/UserDetailsScreen.tsx').UserDetailsScreen} />
      <Stack.Screen name="CreateOuting" getComponent={() => require('../pages/outings/CreateOutingScreen.tsx').CreateOutingScreen} />
      <Stack.Screen name="CreateChatGroup" getComponent={() => require('../pages/chat/CreateChatGroupScreen.tsx').CreateChatGroupScreen} />
      <Stack.Screen name="Notifications" getComponent={() => require('../pages/notifications/NotificationsScreen.tsx').NotificationsScreen} />
      <Stack.Screen name="AccountSettings" getComponent={() => require('../pages/profile/AccountSettingsScreen.tsx').AccountSettingsScreen} />
      <Stack.Screen name="DevicePreferences" getComponent={() => require('../pages/profile/DevicePreferencesScreen.tsx').DevicePreferencesScreen} />
      <Stack.Screen name="MyOutings" getComponent={() => require('../pages/outings/MyOutingsScreen.tsx').MyOutingsScreen} />
      <Stack.Screen name="EditProfile" getComponent={() => require('../pages/profile/EditProfileScreen.tsx').EditProfileScreen} />

    </Stack.Navigator>
  );
}
