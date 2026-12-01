import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { notificationApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import { formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';
import type { NotificationItem } from '../../types';

const GLYPH: Record<string, string> = {
  message: '◍',
  friend_request: '＋',
  friend_accepted: '✓',
  room_invite: '▷',
  room_activity: '◔',
  system: 'ⓘ',
};

export function NotificationsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Notifications'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const client = useQueryClient();
  const notifications = useQuery({ queryKey: qk.notifications, queryFn: () => notificationApi.list() });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: qk.notifications });
    void client.invalidateQueries({ queryKey: qk.notificationsUnread });
  };

  const open = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await notificationApi.markRead(item.id);
        refresh();
      } catch {
        /* opening still works */
      }
    }
    const conversationId = typeof item.data.conversationId === 'string' ? item.data.conversationId : null;
    const roomId = typeof item.data.roomId === 'string' ? item.data.roomId : null;
    if (conversationId) navigation.navigate('Chat', { conversationId });
    else if (roomId) navigation.navigate('WatchParty', { roomId });
    else if (item.type.startsWith('friend')) navigation.navigate('FriendRequests');
    else if (item.type === 'room_invite') navigation.navigate('JoinRoom');
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Notifications"
          onBack={() => navigation.goBack()}
          right={
            <Pressable
              onPress={async () => {
                try {
                  await notificationApi.markAllRead();
                  refresh();
                } catch (err) {
                  Alert.alert('Could not mark read', (err as Error).message);
                }
              }}
              hitSlop={8}
            >
              <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>Mark all</Text>
            </Pressable>
          }
        />
      }
      scroll
    >
      {notifications.isLoading ? (
        <SkeletonList count={5} height={66} />
      ) : notifications.data?.items.length ? (
        <GlassCard padding={6}>
          {notifications.data.items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => void open(item)}
              onLongPress={async () => {
                try {
                  await notificationApi.remove(item.id);
                  refresh();
                } catch (err) {
                  Alert.alert('Could not remove', (err as Error).message);
                }
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                gap: 12,
                padding: 12,
                borderRadius: 14,
                backgroundColor: pressed ? colors.glassSubtle : item.isRead ? 'transparent' : colors.accentSoft,
              })}
            >
              <Text style={{ fontSize: 16, color: colors.accent, width: 20, textAlign: 'center' }}>
                {GLYPH[item.type] ?? '•'}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: item.isRead ? '500' : '700' }}>{item.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2, lineHeight: 17 }}>{item.body}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 4 }}>{formatRelative(item.createdAt)} ago</Text>
              </View>
              {!item.isRead ? (
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent, marginTop: 6 }} />
              ) : null}
            </Pressable>
          ))}
        </GlassCard>
      ) : (
        <EmptyState icon="◔" title="You are all caught up" body="Friend requests, invites and room activity appear here." />
      )}
      <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 14, textAlign: 'center' }}>
        Long-press a notification to remove it.
      </Text>
    </Screen>
  );
}
