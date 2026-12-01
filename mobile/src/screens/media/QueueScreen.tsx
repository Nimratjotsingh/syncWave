import React, { useEffect } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { MediaRow } from '../../components/MediaRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { Screen } from '../../components/Screen';
import { queueApi } from '../../api/endpoints';
import { useRoomStore } from '../../store/roomStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function QueueScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'Queue'>) {
  const { roomId } = route.params;
  const { theme } = useTheme();
  const { colors } = theme;
  const queue = useRoomStore((s) => s.queue);
  const setQueue = useRoomStore((s) => s.setQueue);

  const list = useQuery({ queryKey: ['queue-screen', roomId], queryFn: () => queueApi.list(roomId) });

  useEffect(() => {
    if (list.data) setQueue(list.data.items);
  }, [list.data, setQueue]);

  const vote = useMutation({
    mutationFn: (itemId: string) => queueApi.vote(roomId, itemId),
    onSuccess: (data) => setQueue(data.queue),
    onError: (err: Error) => Alert.alert('Could not vote', err.message),
  });

  const remove = useMutation({
    mutationFn: (itemId: string) => queueApi.remove(roomId, itemId),
    onSuccess: (data) => setQueue(data.queue),
    onError: (err: Error) => Alert.alert('Could not remove', err.message),
  });

  const clear = useMutation({
    mutationFn: () => queueApi.clear(roomId),
    onSuccess: (data) => setQueue(data.queue),
    onError: (err: Error) => Alert.alert('Could not clear', err.message),
  });

  const next = useMutation({
    mutationFn: () => queueApi.next(roomId),
    onSuccess: () => navigation.goBack(),
    onError: (err: Error) => Alert.alert('Nothing to play', err.message),
  });

  return (
    <Screen
      header={
        <GlassHeader
          title="Queue"
          subtitle={`${Math.max(0, queue.length - 1)} up next`}
          onBack={() => navigation.goBack()}
          right={
            <GlassButton label="Add" size="sm" variant="secondary" onPress={() => navigation.navigate('YouTubeDiscovery', { roomId })} />
          }
        />
      }
      scroll
    >
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <GlassButton label="Play next" fullWidth onPress={() => next.mutate()} loading={next.isPending} disabled={!queue.length} />
        </View>
        <GlassButton label="Clear" variant="secondary" onPress={() => clear.mutate()} loading={clear.isPending} disabled={!queue.length} />
      </View>

      {queue.length ? (
        <GlassCard padding={8}>
          {queue.map((item, index) => (
            <View
              key={item.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                borderBottomWidth: index === queue.length - 1 ? 0 : StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                paddingVertical: 4,
              }}
            >
              <Text style={{ width: 20, color: colors.textMuted, fontSize: 11, textAlign: 'center' }}>
                {item.status === 'playing' ? '▶' : index + 1}
              </Text>
              <View style={{ flex: 1 }}>
                <MediaRow
                  compact
                  media={{
                    provider: 'youtube',
                    mediaType: item.mediaType,
                    mediaId: item.mediaId,
                    url: item.mediaUrl,
                    title: item.title,
                    thumbnail: item.thumbnail,
                    duration: item.duration,
                    channel: item.channel,
                  }}
                  subtitle={item.addedByUser ? `Added by ${item.addedByUser.displayName}` : undefined}
                />
              </View>
              <GlassButton
                label={`▲ ${item.votes}`}
                size="sm"
                variant={item.votedByMe ? 'primary' : 'secondary'}
                onPress={() => vote.mutate(item.id)}
              />
              <GlassButton label="✕" size="sm" variant="ghost" onPress={() => remove.mutate(item.id)} />
            </View>
          ))}
        </GlassCard>
      ) : (
        <EmptyState
          icon="≡"
          title="Nothing queued"
          body="Add videos or tracks. Everyone can vote on what plays next."
          actionLabel="Find media"
          onAction={() => navigation.navigate('YouTubeDiscovery', { roomId })}
        />
      )}
    </Screen>
  );
}
