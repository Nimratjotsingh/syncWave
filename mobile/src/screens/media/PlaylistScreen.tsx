import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassInput } from '../../components/glass/GlassInput';
import { MediaRow } from '../../components/MediaRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonCard } from '../../components/glass/Skeleton';
import { mediaApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function PlaylistScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'Playlist'>) {
  const { playlistId } = route.params;
  const { theme } = useTheme();
  const { colors } = theme;
  const client = useQueryClient();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const playlist = useQuery({ queryKey: qk.playlist(playlistId), queryFn: () => mediaApi.playlist(playlistId) });
  const data = playlist.data;

  const addTrack = async () => {
    if (!url.trim()) return;
    setBusy(true);
    try {
      await mediaApi.addTrack(playlistId, url.trim());
      setUrl('');
      await playlist.refetch();
    } catch (err) {
      Alert.alert('Could not add track', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={
        <GlassHeader
          title={data?.name ?? 'Playlist'}
          subtitle={data ? `${data.tracks.length} tracks · ${data.visibility}` : undefined}
          onBack={() => navigation.goBack()}
        />
      }
      scroll
    >
      {playlist.isLoading ? <SkeletonCard lines={5} /> : null}

      {data ? (
        <>
          <GlassCard padding={8} style={{ marginBottom: 16 }}>
            {data.tracks.length ? (
              data.tracks.map((track, index) => (
                <View key={`${track.mediaId}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ width: 18, color: colors.textMuted, fontSize: 11 }}>{index + 1}</Text>
                  <View style={{ flex: 1 }}>
                    <MediaRow
                      media={track}
                      onPress={() => navigation.navigate('CreateRoom', { mediaUrl: track.url, title: track.title })}
                    />
                  </View>
                  <GlassButton
                    label="✕"
                    size="sm"
                    variant="ghost"
                    onPress={async () => {
                      try {
                        await mediaApi.removeTrack(playlistId, index);
                        await playlist.refetch();
                      } catch (err) {
                        Alert.alert('Could not remove', (err as Error).message);
                      }
                    }}
                  />
                </View>
              ))
            ) : (
              <EmptyState compact icon="♫" title="No tracks yet" body="Paste a YouTube link below to add the first one." />
            )}
          </GlassCard>

          <GlassCard style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>Add a track</Text>
            <GlassInput
              value={url}
              onChangeText={setUrl}
              placeholder="YouTube link or video ID"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <View style={{ marginTop: 10 }}>
              <GlassButton label="Add track" size="sm" loading={busy} disabled={!url.trim()} onPress={addTrack} />
            </View>
          </GlassCard>

          <GlassCard>
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>Playlist</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
              {data.description || 'No description.'} Visible to {data.visibility}.
            </Text>
            <View style={{ marginTop: 12 }}>
              <GlassButton
                label="Delete playlist"
                size="sm"
                variant="danger"
                onPress={() => {
                  Alert.alert('Delete playlist?', 'Tracks are not deleted from the source, only from this playlist.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await mediaApi.deletePlaylist(playlistId);
                          void client.invalidateQueries({ queryKey: qk.playlists() });
                          navigation.goBack();
                        } catch (err) {
                          Alert.alert('Could not delete', (err as Error).message);
                        }
                      },
                    },
                  ]);
                }}
              />
            </View>
          </GlassCard>
        </>
      ) : null}
    </Screen>
  );
}
