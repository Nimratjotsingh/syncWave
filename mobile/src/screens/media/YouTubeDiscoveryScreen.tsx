import React, { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassChip } from '../../components/glass/GlassChip';
import { MediaRow } from '../../components/MediaRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { mediaApi, queueApi, roomApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import type { MediaItem } from '../../types';

export function YouTubeDiscoveryScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'YouTubeDiscovery'>) {
  const { roomId, mode } = route.params ?? {};
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [mediaType, setMediaType] = useState<'video' | 'audio'>(mode ?? 'video');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 400);
    return () => clearTimeout(timer);
  }, [input]);

  const search = useQuery({
    queryKey: qk.ytSearch(query, mediaType),
    queryFn: () => mediaApi.searchYouTube(query, mediaType),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
  });

  const trending = useQuery({
    queryKey: qk.ytTrending,
    queryFn: () => mediaApi.trending(),
    enabled: !query,
    staleTime: 10 * 60_000,
  });

  const addToQueue = async (item: MediaItem) => {
    if (!roomId) {
      navigation.navigate('CreateRoom', { mediaUrl: item.url, mediaId: item.mediaId, title: item.title });
      return;
    }
    setBusyId(item.mediaId);
    try {
      await queueApi.add(roomId, { url: item.url, title: item.title, thumbnail: item.thumbnail, mediaType: item.mediaType });
      Alert.alert('Added to queue', `${item.title} is in the queue.`);
    } catch (err) {
      Alert.alert('Could not add', (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const playNow = async (item: MediaItem) => {
    if (!roomId) {
      navigation.navigate('CreateRoom', { mediaUrl: item.url, title: item.title });
      return;
    }
    setBusyId(item.mediaId);
    try {
      await roomApi.control(roomId, { type: 'media-change', url: item.url });
      navigation.goBack();
    } catch (err) {
      Alert.alert('Could not change media', (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const items = query ? search.data?.items : trending.data?.items;

  return (
    <Screen
      header={
        <GlassHeader
          title={roomId ? 'Add to room' : 'Find something to play'}
          subtitle="Search works without an API key"
          onBack={() => navigation.goBack()}
        />
      }
      bottomInset={false}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.inputBackground,
          borderRadius: radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          height: 44,
          marginBottom: 10,
        }}
      >
        <Text style={{ color: colors.textMuted }}>⌕</Text>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Search YouTube"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          style={{ flex: 1, color: colors.text, fontSize: 14 }}
          returnKeyType="search"
        />
      </View>

      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
        <GlassChip label="Videos" selected={mediaType === 'video'} onPress={() => setMediaType('video')} />
        <GlassChip label="Music" selected={mediaType === 'audio'} onPress={() => setMediaType('audio')} />
        {!roomId ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'flex-end' }}>
            <Text style={{ color: colors.textMuted, fontSize: 10 }}>Picking one creates a room</Text>
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1, paddingBottom: 20 }}>
        {search.isLoading || trending.isLoading ? (
          <SkeletonList count={6} height={62} />
        ) : items?.length ? (
          <GlassCard padding={8}>
            {items.map((item) => (
              <View key={`${item.mediaId}-${item.url}`}>
                <MediaRow media={item} subtitle={item.channel ?? item.provider} />
                <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 92, paddingBottom: 10 }}>
                  {roomId ? (
                    <>
                      <GlassButton
                        label={busyId === item.mediaId ? '…' : 'Play now'}
                        size="sm"
                        onPress={() => playNow(item)}
                        disabled={busyId !== null}
                      />
                      <GlassButton
                        label="Queue"
                        size="sm"
                        variant="secondary"
                        onPress={() => addToQueue(item)}
                        disabled={busyId !== null}
                      />
                    </>
                  ) : (
                    <GlassButton label="Start room with this" size="sm" onPress={() => addToQueue(item)} />
                  )}
                </View>
              </View>
            ))}
          </GlassCard>
        ) : query ? (
          <EmptyState
            icon="⌕"
            title="No results"
            body="The public catalog may be rate-limited. Try a different search in a moment."
          />
        ) : (
          <EmptyState
            icon="▷"
            title="Trending is unavailable"
            body="Search for something to play. No developer key is required — results come from public YouTube data."
          />
        )}
      </View>
    </Screen>
  );
}
