export type RootStackParamList = {
  Splash: undefined;
  Onboarding: undefined;
  Login: undefined;
  Register: undefined;
  VerifyEmail: { token?: string } | undefined;
  ForgotPassword: undefined;
  ResetPassword: { token?: string } | undefined;

  Main: undefined;

  Chat: { conversationId: string; title?: string; type?: 'private' | 'group' };
  ChatDetails: { conversationId: string };
  UserProfile: { userId: string };
  EditProfile: undefined;
  Friends: undefined;
  FriendRequests: undefined;
  SearchUsers: undefined;
  BlockedUsers: undefined;

  CreateRoom: { mediaUrl?: string; mediaId?: string; title?: string } | undefined;
  JoinRoom: undefined;
  WatchParty: { roomId: string };
  RoomSettings: { roomId: string };
  RoomReport: { roomId: string; targetUserId?: string };
  RoomInvite: { roomId: string; roomCode?: string };
  ListenTogether: { roomId: string };
  VoiceRoom: { roomId: string };

  YouTubeDiscovery: { roomId?: string; mode?: 'video' | 'audio' } | undefined;
  Queue: { roomId: string };
  Playlists: undefined;
  Playlist: { playlistId: string };

  BrowserHistory: undefined;
  Bookmarks: undefined;

  Notifications: undefined;
  Settings: undefined;
  PrivacySettings: undefined;
  ThemeSettings: undefined;
  About: undefined;
};

export type TabParamList = {
  Home: undefined;
  Chats: undefined;
  Watch: undefined;
  Browser: undefined;
  Profile: undefined;
};
