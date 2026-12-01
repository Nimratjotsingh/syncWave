import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useQuery } from '@tanstack/react-query';
import { GlassTabBar } from '../components/glass/GlassTabBar';
import { notificationApi } from '../api/endpoints';
import { useTheme } from '../theme/ThemeProvider';
import { HomeScreen } from '../screens/main/HomeScreen';
import { ChatsScreen } from '../screens/main/ChatsScreen';
import { WatchScreen } from '../screens/main/WatchScreen';
import { BrowserScreen } from '../screens/main/BrowserScreen';
import { ProfileScreen } from '../screens/main/ProfileScreen';
import type { TabParamList } from '../navigation/types';

const Tabs = createBottomTabNavigator<TabParamList>();

export function MainTabs() {
  const { theme } = useTheme();
  const unread = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => notificationApi.unread(),
    refetchInterval: 60_000,
  });

  return (
    <Tabs.Navigator
    screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: 'transparent', borderTopWidth: 0, elevation: 0, position: 'absolute' },
        sceneStyle: { backgroundColor: theme.colors.background },
      }}
      tabBar={(props) => <GlassTabBar {...props} />}
      
    >
      <Tabs.Screen name="Home" component={HomeScreen} options={{ tabBarLabel: 'Home' }} />
      <Tabs.Screen name="Chats" component={ChatsScreen} options={{ tabBarLabel: 'Chats' }} />
      <Tabs.Screen name="Watch" component={WatchScreen} options={{ tabBarLabel: 'Watch' }} />
      <Tabs.Screen name="Browser" component={BrowserScreen} options={{ tabBarLabel: 'Browser' }} />
      <Tabs.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Profile',
          tabBarBadge: unread.data?.count ? (unread.data.count > 99 ? '99+' : unread.data.count) : undefined,
        }}
      />
    </Tabs.Navigator>
  );
}
