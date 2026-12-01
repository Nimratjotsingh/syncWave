import React from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuthStore } from '../store/authStore';
import { useTheme } from '../theme/ThemeProvider';
import { navigationRef } from './navigationRef';
import { MainTabs } from './MainTabs';
import { MiniPlayer } from '../components/MiniPlayer';
import type { RootStackParamList } from './types';

import { SplashScreen } from '../screens/auth/SplashScreen';
import { OnboardingScreen } from '../screens/auth/OnboardingScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { VerifyEmailScreen } from '../screens/auth/VerifyEmailScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';

import { ChatScreen } from '../screens/chat/ChatScreen';
import { ChatDetailsScreen } from '../screens/chat/ChatDetailsScreen';
import { UserProfileScreen } from '../screens/profile/UserProfileScreen';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import { FriendsScreen } from '../screens/profile/FriendsScreen';
import { FriendRequestsScreen } from '../screens/profile/FriendRequestsScreen';
import { SearchUsersScreen } from '../screens/profile/SearchUsersScreen';
import { BlockedUsersScreen } from '../screens/profile/BlockedUsersScreen';
import { SettingsScreen } from '../screens/profile/SettingsScreen';
import { PrivacySettingsScreen } from '../screens/profile/PrivacySettingsScreen';
import { ThemeSettingsScreen } from '../screens/profile/ThemeSettingsScreen';
import { NotificationsScreen } from '../screens/profile/NotificationsScreen';
import { AboutScreen } from '../screens/profile/AboutScreen';

import { CreateRoomScreen } from '../screens/rooms/CreateRoomScreen';
import { JoinRoomScreen } from '../screens/rooms/JoinRoomScreen';
import { WatchPartyScreen } from '../screens/rooms/WatchPartyScreen';
import { RoomSettingsScreen } from '../screens/rooms/RoomSettingsScreen';
import { RoomReportScreen } from '../screens/rooms/RoomReportScreen';
import { RoomInviteScreen } from '../screens/rooms/RoomInviteScreen';
import { ListenTogetherScreen } from '../screens/rooms/ListenTogetherScreen';
import { VoiceRoomScreen } from '../screens/rooms/VoiceRoomScreen';

import { YouTubeDiscoveryScreen } from '../screens/media/YouTubeDiscoveryScreen';
import { QueueScreen } from '../screens/media/QueueScreen';
import { PlaylistsScreen } from '../screens/media/PlaylistsScreen';
import { PlaylistScreen } from '../screens/media/PlaylistScreen';
import { BrowserHistoryScreen } from '../screens/browser/BrowserHistoryScreen';
import { BookmarksScreen } from '../screens/browser/BookmarksScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * One stack whose auth group is chosen from the store. Signing in or out swaps
 * the group, which clears stale screens instead of leaving protected routes on
 * the history.
 */
export function RootNavigator() {
  const status = useAuthStore((s) => s.status);
  const { theme, scheme } = useTheme();

  const navTheme = {
    ...(scheme === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(scheme === 'dark' ? DarkTheme : DefaultTheme).colors,
      background: theme.colors.background,
      card: theme.colors.backgroundSecondary,
      text: theme.colors.text,
      border: theme.colors.border,
      primary: theme.colors.accent,
    },
  };

  return (
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
        {status === 'booting' ? (
          <Stack.Screen name="Splash" component={SplashScreen} />
        ) : status === 'signedOut' ? (
          <>
            <Stack.Screen name="Onboarding" component={OnboardingScreen} />
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
            <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
            <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
            <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} />
            <Stack.Screen name="Chat" component={ChatScreen} />
            <Stack.Screen name="ChatDetails" component={ChatDetailsScreen} />
            <Stack.Screen name="UserProfile" component={UserProfileScreen} />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} />
            <Stack.Screen name="Friends" component={FriendsScreen} />
            <Stack.Screen name="FriendRequests" component={FriendRequestsScreen} />
            <Stack.Screen name="SearchUsers" component={SearchUsersScreen} />
            <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
            <Stack.Screen name="Settings" component={SettingsScreen} />
            <Stack.Screen name="PrivacySettings" component={PrivacySettingsScreen} />
            <Stack.Screen name="ThemeSettings" component={ThemeSettingsScreen} />
            <Stack.Screen name="About" component={AboutScreen} />

            <Stack.Screen name="CreateRoom" component={CreateRoomScreen} />
            <Stack.Screen name="JoinRoom" component={JoinRoomScreen} />
            <Stack.Screen name="WatchParty" component={WatchPartyScreen} />
            <Stack.Screen name="RoomSettings" component={RoomSettingsScreen} />
            <Stack.Screen name="RoomReport" component={RoomReportScreen} />
            <Stack.Screen name="RoomInvite" component={RoomInviteScreen} />
            <Stack.Screen name="ListenTogether" component={ListenTogetherScreen} />
            <Stack.Screen name="VoiceRoom" component={VoiceRoomScreen} />

            <Stack.Screen name="YouTubeDiscovery" component={YouTubeDiscoveryScreen} />
            <Stack.Screen name="Queue" component={QueueScreen} />
            <Stack.Screen name="Playlists" component={PlaylistsScreen} />
            <Stack.Screen name="Playlist" component={PlaylistScreen} />

            <Stack.Screen name="BrowserHistory" component={BrowserHistoryScreen} />
            <Stack.Screen name="Bookmarks" component={BookmarksScreen} />
          </>
        )}
      </Stack.Navigator>
      {status === 'signedIn' ? <MiniPlayer /> : null}
    </NavigationContainer>
  );
}
