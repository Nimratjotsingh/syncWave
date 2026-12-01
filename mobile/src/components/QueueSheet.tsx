import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { GlassBottomSheet } from './glass/GlassBottomSheet';
import { GlassButton } from './glass/GlassButton';
import { GlassSurface } from './glass/GlassSurface';
import { EmptyState } from './glass/EmptyState';
import { MediaRow } from './MediaRow';
import { useTheme } from '../theme/ThemeProvider';
import { queueApi } from '../api/endpoints';
import { qk } from '../api/queryClient';
import { useRoomStore } from '../store/roomStore';
import { getSocket } from '../realtime/socket';
import { navigate } from '../navigation/navigationRef';
import type { QueueItem } from '../types';

/**
 * Collaborative queue. Every mutation is broadcast by the server, so this sheet
 * never edits local order optimistically beyond the response it receives.
 */
export function QueueSheet({
  visible,
  onClose,
  roomId,
  canManage,
}: {
  visible: boolean;
  onClose: () => void;
  roomId: string;
  canManage: boolean;
}) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const queue = useRoomStore((s) => s.queue);
  const setQueue = useRoomStore((s) => s.setQueue);
  const client = useQueryClient();
  const socket = getSocket();

  const vote = useMutation({
    mutationFn: (item: QueueItem) => queueApi.vote(roomId, item.id),
    onSuccess: (data) => setQueue(data.queue),
    onError: (err: Error) => Alert.alert('Could not vote', err.message),
  });

  const remove = useMutation({
    mutationFn: (item: QueueItem) => queueApi.remove(roomId, item.id),
    onSuccess: (data) => setQueue(data.queue),
    onError: (err: Error) => Alert.alert('Could not remove', err.message),
  });

  const next = useMutation({
    mutationFn: () => queueApi.next(roomId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.queue(roomId) });
      void client.invalidateQueries({ queryKey: qk.room(roomId) });
    },
    onError: (err: Error) => Alert.alert('Nothing to play', err.message),
  });

  const clear = useMutation({
    mutationFn: () => queueApi.clear(roomId),
    onSuccess: (data) => setQueue(data.queue),
    onError: (err: Error) => Alert.alert('Could not clear queue', err.message),
  });

  const playing = queue.find((item) => item.status === 'playing') ?? queue[0];
  const upcoming = queue.filter((item) => item.id !== playing?.id);

  return (
    <GlassBottomSheet visible={visible} onClose={onClose} title="Up next" heightRatio={0.82}>
      <View style={{ flex: 1, paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <GlassButton
              label="Add media"
              size="sm"
              variant="secondary"
              onPress={() => {
                onClose();
                navigate('YouTubeDiscovery', { roomId });
              }}
              fullWidth
            />
          </View>
          <GlassButton
            label="Play next"
            size="sm"
            onPress={() => next.mutate()}
            loading={next.isPending}
            disabled={!queue.length}
          />
          {canManage ? (
            <GlassButton
              label="Clear"
              size="sm"
              variant="secondary"
              onPress={() => clear.mutate()}
              loading={clear.isPending}
              disabled={!queue.length}
            />
          ) : null}
        </View>

        {socket ? (
          <Text style={{ color: colors.textMuted, fontSize: 11, marginBottom: 8 }}>
            Changes sync to everyone in the room.
          </Text>
        ) : null}

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          {!queue.length ? (
            <EmptyState
              icon="≡"
              title="The queue is empty"
              body="Add a YouTube link or pick something from discovery. Votes decide what plays next."
              actionLabel="Find something to play"
              onAction={() => {
                onClose();
                navigate('YouTubeDiscovery', { roomId });
              }}
            />
          ) : null}

          {playing ? (
            <View style={{ marginBottom: 14 }}>
              <Text style={styles.section(colors.textMuted)}>NOW PLAYING</Text>
              <GlassSurface variant="subtle" radius={radii.md} style={{ padding: 8, overflow: 'hidden' }}>
                <MediaRow
                  media={{
                    provider: (playing.mediaProvider as never) ?? 'youtube',
                    mediaType: playing.mediaType,
                    mediaId: playing.mediaId,
                    url: playing.mediaUrl,
                    title: playing.title,
                    thumbnail: playing.thumbnail,
                    duration: playing.duration,
                    channel: playing.channel,
                  }}
                />
              </GlassSurface>
            </View>
          ) : null}

          {upcoming.length ? (
            <Text style={styles.section(colors.textMuted)}>QUEUED · {upcoming.length}</Text>
          ) : null}

          {upcoming.map((item, index) => (
            <View
              key={item.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                paddingVertical: 4,
              }}
            >
              <Text style={{ color: colors.textMuted, fontSize: 12, width: 18 }}>{index + 1}</Text>
              <View style={{ flex: 1 }}>
                <MediaRow
                  compact
                  media={{
                    provider: (item.mediaProvider as never) ?? 'youtube',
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
                onPress={() => vote.mutate(item)}
              />
              {canManage ? (
                <GlassButton label="✕" size="sm" variant="ghost" onPress={() => remove.mutate(item)} />
              ) : null}
            </View>
          ))}
        </ScrollView>
      </View>
    </GlassBottomSheet>
  );
}

const styles = {
  section: (color: string) =>
    ({
      color,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1,
      marginBottom: 6,
    }) as const,
};
