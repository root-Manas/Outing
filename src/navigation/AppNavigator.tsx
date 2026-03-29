import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { OutingsScreen } from '../screens/OutingsScreen';
import { FeedScreen } from '../screens/FeedScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { MeScreen } from '../screens/MeScreen';
import { GroupDetailsScreen } from '../screens/details/GroupDetailsScreen';
import { UserDetailsScreen } from '../screens/details/UserDetailsScreen';
import { OutingDetailsScreen } from '../screens/details/OutingDetailsScreen';
import { PostDetailsScreen } from '../screens/details/PostDetailsScreen';
import { CreateOutingScreen } from '../screens/CreateOutingScreen';
import { CreateChatGroupScreen } from '../screens/CreateChatGroupScreen';
import { SearchOverlayScreen } from '../screens/SearchOverlayScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { MyOutingsScreen } from '../screens/MyOutingsScreen';
import { EditProfileScreen } from '../screens/EditProfileScreen';


const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function BottomTabBar({ state, navigation }: any) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [createOpen, setCreateOpen] = useState(false);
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
  const openCreateOuting = () => {
    closeCreate();
    navigation.getParent()?.navigate('CreateOuting');
  };
  const openCreatePost = () => {
    closeCreate();
    navigation.navigate('FeedTab', { openComposer: true });
  };
  const activeTabName = tabs[state.index]?.name;
  const showFloatingCreate = activeTabName === 'OutingsTab' || activeTabName === 'FeedTab';

  const actionsByTab: Record<string, { label: string; run: () => void }[]> = {
    OutingsTab: [{ label: 'Create Outing', run: openCreateOuting }],
    FeedTab: [{ label: 'Create Post', run: openCreatePost }],
    MeTab: [],
  };
  const activeActions = actionsByTab[activeTabName] || [];

  const onFabPress = () => {
    if (activeActions.length === 1) {
      activeActions[0].run();
      return;
    }
    setCreateOpen(true);
  };

  return (
    <View style={{ position: 'relative', backgroundColor: t.bg }}>
      <Modal visible={createOpen} transparent animationType="fade" onRequestClose={closeCreate}>
        <Pressable onPress={closeCreate} style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: t.bg,
              borderTopWidth: 2,
              borderTopColor: t.border,
              paddingHorizontal: 18,
              paddingTop: 18,
              paddingBottom: 24 + insets.bottom,
              gap: 10,
            }}
          >
            <Text style={{ fontFamily: 'Syne_0', fontSize: 12, color: t.textMute, letterSpacing: 1, textTransform: 'uppercase' }}>
              Create
            </Text>
            {activeActions.map((action) => (
              <Pressable key={action.label} onPress={action.run} style={{ backgroundColor: t.surface, borderWidth: 2, borderColor: t.border, paddingVertical: 14, paddingHorizontal: 14 }}>
                <Text style={{ fontFamily: 'Syne_0', fontSize: 14, color: t.text }}>{action.label}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {showFloatingCreate ? (
        <Pressable
          onPress={onFabPress}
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

function MainTabsScreen() {
  return (
    <Tab.Navigator
      initialRouteName="OutingsTab"
      tabBar={(props) => <BottomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="OutingsTab" component={OutingsScreen} />
      <Tab.Screen name="FeedTab" component={FeedScreen} />
      <Tab.Screen name="SearchTab" component={SearchOverlayScreen} />
      <Tab.Screen name="ChatTab" component={ChatScreen} />
      <Tab.Screen name="MeTab" component={MeScreen} />
    </Tab.Navigator>
  );
}
MainTabsScreen.displayName = 'MainTabsScreen';

export function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ 
      headerShown: false, 
      animation: 'slide_from_right',
      gestureEnabled: true,
      gestureDirection: 'horizontal'
    }}>
      <Stack.Screen name="Main" component={MainTabsScreen} />
      <Stack.Screen name="GroupDetails" component={GroupDetailsScreen} />
      <Stack.Screen name="OutingDetails" component={OutingDetailsScreen} />
      <Stack.Screen name="PostDetails" component={PostDetailsScreen} />
      <Stack.Screen name="UserDetails" component={UserDetailsScreen} />
      <Stack.Screen name="CreateOuting" component={CreateOutingScreen} />
      <Stack.Screen name="CreateChatGroup" component={CreateChatGroupScreen} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen name="MyOutings" component={MyOutingsScreen} />
      <Stack.Screen name="EditProfile" component={EditProfileScreen} />

    </Stack.Navigator>
  );
}
