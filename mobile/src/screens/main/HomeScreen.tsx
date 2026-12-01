import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassChip } from '../../components/glass/GlassChip';
import {Bell} from 'lucide-react-native'
import { RoomCard } from '../../components/RoomCard';
import { MediaRow } from '../../components/MediaRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { mediaApi, roomApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import {Users,Music,Hash,Plus} from 'lucide-react-native'

type Nav = NativeStackNavigationProp<RootStackParamList>;

const QUICK_ACTIONS = [
  { key: 'create', glyph: <Plus color={'#2F6BFF'}/>, label: 'New room', route: 'CreateRoom' as const },
  { key: 'join', glyph: <Hash color={'#2F6BFF'}/>, label: 'Join code', route: 'JoinRoom' as const },
  { key: 'listen', glyph: <Music color={'#2F6BFF'}/>, label: 'Music', route: 'Watch' as const },
  { key: 'friends', glyph: <Users color={'#2F6BFF'}/>, label: 'Friends', route: 'Friends' as const },
];

export function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const { theme } = useTheme();
  const { colors } = theme;
  const user = useAuthStore((s) => s.user);

  const mine = useQuery({ queryKey: qk.roomsMine, queryFn: roomApi.mine });
  const friends = useQuery({ queryKey: qk.roomsFriends, queryFn: roomApi.friendsRooms });
  const trending = useQuery({
    queryKey: qk.roomsDiscover({ sort: 'trending' }),
    queryFn: () => roomApi.discover({ sort: 'trending', limit: 6 }),
  });
  const history = useQuery({ queryKey: qk.history, queryFn: mediaApi.history });

  const activeRooms = mine.data?.items.filter((room) => !room.endedAt) ?? [];
  const friendRooms = friends.data?.items ?? [];
  const live = trending.data?.items.filter((room) => room.participantCount > 0) ?? [];

  return (
    <Screen
      header={
        <GlassHeader
          title={`Hey, ${user?.displayName?.split(' ')[0] ?? 'there'}`}
          subtitle="Pick a room or start your own"
          right={
            <Pressable onPress={() => navigation.navigate('Notifications')} hitSlop={10} accessibilityLabel="Notifications">
              
                <Bell size={22} color={colors.text} />
              
            </Pressable>
          }
        />
      }
      scroll
      bottomInset={false}
      contentStyle={{ paddingBottom: 120 }}
    >
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
        {QUICK_ACTIONS.map((action) => (
          <Pressable
            key={action.key}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() =>
              (navigation.navigate as unknown as (name: string) => void)(action.route)
            }
            style={styles.quick}
          >
            <GlassCard padding={10} radius={18} style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 20, color: colors.accent }}>{action.glyph}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 10, fontWeight: '600', marginTop: 6, textAlign: 'center' }}>
                {action.label}
              </Text>
            </GlassCard>
          </Pressable>
        ))}
      </View>

      <Section title="Continue watching" actionLabel="History" onAction={() => navigation.navigate('BrowserHistory')}>
        {history.isLoading ? (
          <SkeletonList count={2} height={64} />
        ) : history.data?.items.length ? (
          <GlassCard padding={10}>
            {history.data.items.slice(0, 3).map((item) => (
              <MediaRow
                key={item.id}
                compact
                media={item.media}
                onPress={() =>
                  navigation.navigate('CreateRoom', {
                    mediaUrl: item.media.url,
                    mediaId: item.media.mediaId,
                    title: item.media.title,
                  })
                }
              />
            ))}
          </GlassCard>
        ) : (
          <EmptyState
            compact
            icon="▷"
            title="Nothing watched yet"
            body="Open a room and play something — it will show up here."
            actionLabel="Browse rooms"
            onAction={() => (navigation.navigate as unknown as (name: string) => void)('Watch')}
          />
        )}
      </Section>

      <Section title="Your rooms" actionLabel="Create" onAction={() => navigation.navigate('CreateRoom')}>
        {mine.isLoading ? (
          <SkeletonList count={2} height={120} />
        ) : activeRooms.length ? (
          activeRooms.map((room) => (
            <RoomCard key={room.id} room={room} onPress={() => navigation.navigate('WatchParty', { roomId: room.id })} />
          ))
        ) : (
          <EmptyState
            compact
            icon="＋"
            title="No active rooms"
            body="Rooms you host stay here while they are live."
            actionLabel="Create a room"
            onAction={() => navigation.navigate('CreateRoom')}
          />
        )}
      </Section>

      {friendRooms.length ? (
        <Section title="Friends are watching">
          {friendRooms.map((room) => (
            <RoomCard key={room.id} room={room} compact onPress={() => navigation.navigate('WatchParty', { roomId: room.id })} />
          ))}
        </Section>
      ) : null}

      <Section
        title="Happening now"
        actionLabel="Discover"
        onAction={() => (navigation.navigate as unknown as (name: string) => void)('Watch')}
      >
        {trending.isLoading ? (
          <SkeletonList count={2} height={120} />
        ) : live.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 20 }}>
            {live.map((room) => (
              <View key={room.id} style={{ width: 240 }}>
                <RoomCard room={room} compact onPress={() => navigation.navigate('WatchParty', { roomId: room.id })} />
              </View>
            ))}
          </ScrollView>
        ) : (
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>No public rooms are live right now.</Text>
        )}
      </Section>

      <GlassCard glow style={{ marginTop: 8 }}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>No API keys, no copies</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 6 }}>
          Playback uses the official YouTube embed. SyncWave never downloads or proxies video, so ads, DRM and regional
          restrictions stay exactly as they are on YouTube.
        </Text>
      </GlassCard>
    </Screen>
  );
}

function Section({
  title,
  actionLabel,
  onAction,
  children,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();
  const { colors } = theme;
  return (
    <View style={{ marginBottom: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', letterSpacing: -0.2 }}>{title}</Text>
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} hitSlop={8}>
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  quick: { flex: 1 },
});
