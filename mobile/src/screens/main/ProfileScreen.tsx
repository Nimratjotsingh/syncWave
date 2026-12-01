import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassChip } from '../../components/glass/GlassChip';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassModal } from '../../components/glass/GlassModal';
import { Avatar } from '../../components/glass/Avatar';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import { friendApi, notificationApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import type { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MENU: { label: string; glyph: string; route: keyof RootStackParamList }[] = [
  { label: 'Edit profile', glyph: '✎', route: 'EditProfile' },
  { label: 'Friends', glyph: '◍', route: 'Friends' },
  { label: 'Friend requests', glyph: '＋', route: 'FriendRequests' },
  { label: 'Notifications', glyph: '◔', route: 'Notifications' },
  { label: 'Playlists', glyph: '♫', route: 'Playlists' },
  { label: 'Bookmarks', glyph: '☆', route: 'Bookmarks' },
  { label: 'Watch history', glyph: '▷', route: 'BrowserHistory' },
  { label: 'Settings', glyph: '⚙', route: 'Settings' },
  { label: 'Appearance', glyph: '◐', route: 'ThemeSettings' },
  { label: 'Privacy', glyph: '⌘', route: 'PrivacySettings' },
  { label: 'About SyncWave', glyph: 'ⓘ', route: 'About' },
];

export function ProfileScreen() {
  const navigation = useNavigation<Nav>();
  const { theme, mode, setMode, scheme } = useTheme();
  const { colors, radii } = theme;
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const [confirmSignOut, setConfirmSignOut] = React.useState(false);

  const friends = useQuery({ queryKey: qk.friends, queryFn: friendApi.list });
  const requests = useQuery({
    queryKey: qk.friendRequests,
    queryFn: friendApi.requests,
    refetchInterval: 60_000,
  });
  const unread = useQuery({ queryKey: qk.notificationsUnread, queryFn: notificationApi.unread });
  const pending = requests.data?.incoming.length ?? 0;

  return (
    <Screen header={<GlassHeader title="Profile" />} scroll bottomInset={false} contentStyle={{ paddingBottom: 120 }}>
      <GlassCard glow style={{ alignItems: 'center', marginBottom: 18 }}>
        <Avatar uri={user?.avatar} name={user?.displayName} size={82} ring />
        <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700', marginTop: 12, letterSpacing: -0.4 }}>
          {user?.displayName}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 2 }}>@{user?.username}</Text>
        {user?.bio ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 10, lineHeight: 19 }}>
            {user.bio}
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Stat label="Friends" value={friends.data?.items.length ?? user?.friendsCount ?? 0} />
          <Stat label="Requests" value={pending} accent={pending > 0} />
          <Stat label="Unread" value={unread.data?.count ?? 0} accent={(unread.data?.count ?? 0) > 0} />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 18 }}>
          <GlassButton label="Edit profile" size="sm" variant="secondary" onPress={() => navigation.navigate('EditProfile')} />
          <GlassButton label="Find people" size="sm" onPress={() => navigation.navigate('SearchUsers')} />
        </View>
      </GlassCard>

      <GlassCard padding={0} style={{ marginBottom: 16 }}>
        {MENU.map((item, index) => (
          <Pressable
            key={item.label}
            onPress={() => navigation.navigate(item.route as never)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 16,
              paddingVertical: 14,
              borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: colors.border,
              backgroundColor: pressed ? colors.glassSubtle : 'transparent',
            })}
          >
            <Text style={{ width: 22, textAlign: 'center', color: colors.accent, fontSize: 15 }}>{item.glyph}</Text>
            <Text style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '500' }}>{item.label}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 16 }}>›</Text>
          </Pressable>
        ))}
      </GlassCard>

      <GlassCard style={{ marginBottom: 18 }}>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginBottom: 10 }}>Appearance</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <GlassChip label="System" selected={mode === 'system'} onPress={() => setMode('system')} />
          <GlassChip label="Light" selected={mode === 'light'} onPress={() => setMode('light')} />
          <GlassChip label="Dark" selected={mode === 'dark'} onPress={() => setMode('dark')} />
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 10 }}>
          Currently using the {scheme} theme. Glass blur can be disabled in Settings for older devices.
        </Text>
      </GlassCard>

      <GlassButton label="Sign out" variant="danger" fullWidth onPress={() => setConfirmSignOut(true)} />

      <GlassModal
        visible={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title="Sign out?"
        description="You will need your password to sign back in. Room sessions you host stay live until they end."
        confirmLabel="Sign out"
        destructive
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut();
        }}
      />
    </Screen>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  return (
    <View
      style={{
        minWidth: 84,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: radii.md,
        backgroundColor: colors.glassSubtle,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        alignItems: 'center',
      }}
    >
      <Text style={{ color: accent ? colors.accent : colors.text, fontSize: 18, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 2 }}>{label}</Text>
    </View>
  );
}
