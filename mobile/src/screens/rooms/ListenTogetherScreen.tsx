import React, { useEffect, useRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassSurface } from '../../components/glass/GlassSurface';
import { GlassButton } from '../../components/glass/GlassButton';
import { ScreenBackground } from '../../components/glass/ScreenBackground';
import { YouTubePlayer, type YouTubePlayerHandle } from '../../components/YouTubePlayer';
import { BrowserMediaPlayer, type BrowserPlayerHandle } from '../../components/BrowserMediaPlayer';
import { useRoomSync } from '../../hooks/useRoomSync';
import { useRoomStore } from '../../store/roomStore';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import { formatDuration } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';

/** Audio-first room: large artwork, shared controls and a voting queue. */
export function ListenTogetherScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'ListenTogether'>) {
  const { roomId } = route.params;
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const user = useAuthStore((s) => s.user);
  const sync = useRoomSync(roomId);
  const playerRef = useRef<YouTubePlayerHandle>(null);
  const browserRef = useRef<BrowserPlayerHandle>(null);
  const lastRevision = useRef(-1);
  const position = useRef(0);

  const playerCommand = (command: Parameters<YouTubePlayerHandle['command']>[0]) => {
    playerRef.current?.command(command);
    browserRef.current?.command(command);
  };

  const room = sync.room;
  const playback = sync.playback;
  const media = playback?.media ?? room?.currentMedia ?? null;
  const queue = useRoomStore((s) => s.queue);
  const canControl = Boolean(room && (room.ownerId === user?.id || room.viewerRole === 'moderator' || room.roomPermissions.everyoneControls));

  useEffect(() => {
    if (!media || !playback) return;
    if (lastRevision.current === playback.revision) return;
    lastRevision.current = playback.revision;
    playerCommand({ type: 'seek', position: sync.expectedPosition() });
    playerCommand({ type: playback.state === 'playing' ? 'play' : 'pause' });
  }, [media, playback, sync]);

  const toggle = async () => {
    if (!canControl) return;
    try {
      // The server derives the position from the room clock for everyone.
      if (playback?.state === 'playing') await sync.pause();
      else await sync.play();
    } catch (err) {
      Alert.alert('Playback unchanged', (err as Error).message);
    }
  };

  const progress = media?.duration ? Math.min(1, position.current / media.duration) : 0;

  return (
    <ScreenBackground>
      <GlassHeader
        title="Listening"
        subtitle={room?.name}
        onBack={() => navigation.goBack()}
        right={
          <Pressable onPress={() => navigation.navigate('Queue', { roomId })} hitSlop={8}>
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>Queue</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
        {media?.mediaId ? (
          <View style={{ position: 'absolute', width: 320, height: 180, left: -1000, opacity: 0 }} pointerEvents="none">
            {media.provider === 'youtube' ? (
              <YouTubePlayer
                ref={playerRef}
                videoId={media.mediaId}
                startPosition={sync.expectedPosition()}
                autoplay={playback?.state === 'playing'}
                controls={false}
                style={{ flex: 1 }}
                onPosition={(value) => {
                  position.current = value;
                }}
              />
            ) : (
              <BrowserMediaPlayer
                ref={browserRef}
                url={media.url}
                style={{ flex: 1 }}
                onReady={() => {
                  if (playback?.state === 'playing') playerCommand({ type: 'play' });
                }}
                onPosition={(value) => {
                  position.current = value;
                }}
              />
            )}
          </View>
        ) : null}

        <GlassCard glow style={{ alignItems: 'center', marginBottom: 16 }}>
          <View
            style={{
              width: 210,
              height: 210,
              borderRadius: radii.xl,
              overflow: 'hidden',
              backgroundColor: colors.skeleton,
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: 6,
            }}
          >
            {media?.thumbnail ? (
              <Image source={{ uri: media.thumbnail }} style={StyleSheet.absoluteFill} contentFit="cover" transition={220} />
            ) : (
              <Text style={{ fontSize: 58, color: colors.accent }}>♫</Text>
            )}
          </View>

          <Text numberOfLines={2} style={{ color: colors.text, fontSize: 19, fontWeight: '700', marginTop: 16, textAlign: 'center' }}>
            {media?.title ?? 'Nothing playing'}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
            {media?.artist ?? media?.channel ?? 'SyncWave radio'}
          </Text>

          <View style={{ width: '100%', marginTop: 18 }}>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' }}>
              <View style={{ width: `${progress * 100}%`, height: 3, backgroundColor: colors.accent }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <Text style={{ color: colors.textMuted, fontSize: 10 }}>{formatDuration(position.current)}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 10 }}>{formatDuration(media?.duration)}</Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 14 }}>
            <Pressable onPress={() => void sync.seek(Math.max(0, position.current - 15))} disabled={!canControl} hitSlop={8}>
              <Text style={{ color: canControl ? colors.textSecondary : colors.textMuted, fontSize: 12, fontWeight: '700' }}>−15</Text>
            </Pressable>
            <Pressable
              onPress={toggle}
              disabled={!canControl}
              style={{
                width: 62,
                height: 62,
                borderRadius: 31,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: canControl ? colors.text : colors.border,
              }}
              accessibilityLabel={playback?.state === 'playing' ? 'Pause' : 'Play'}
            >
              <Text style={{ color: colors.textInverse, fontSize: 21 }}>{playback?.state === 'playing' ? '❚❚' : '▶'}</Text>
            </Pressable>
            <Pressable onPress={() => void sync.seek(position.current + 15)} disabled={!canControl} hitSlop={8}>
              <Text style={{ color: canControl ? colors.textSecondary : colors.textMuted, fontSize: 12, fontWeight: '700' }}>+15</Text>
            </Pressable>
          </View>

          <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 12 }}>
            {canControl ? 'Controls apply to everyone in the room' : 'Only the host controls playback'}
          </Text>
        </GlassCard>

        <GlassSurface variant="subtle" radius={radii.md} style={{ padding: 12, overflow: 'hidden', marginBottom: 16 }}>
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
            UP NEXT · {Math.max(0, queue.length - 1)}
          </Text>
          {queue.length <= 1 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              The queue is empty. Add tracks from discovery and vote them up.
            </Text>
          ) : (
            queue.slice(1, 4).map((item, index) => (
              <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                <Text style={{ color: colors.textMuted, fontSize: 11, width: 14 }}>{index + 1}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: colors.textSecondary, fontSize: 12 }}>
                  {item.title}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>▲ {item.votes}</Text>
              </View>
            ))
          )}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <GlassButton label="Open queue" size="sm" variant="secondary" onPress={() => navigation.navigate('Queue', { roomId })} />
            <GlassButton label="Add music" size="sm" onPress={() => navigation.navigate('YouTubeDiscovery', { roomId, mode: 'audio' })} />
          </View>
        </GlassSurface>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <GlassButton
            label="Video view"
            size="sm"
            variant="secondary"
            onPress={() => navigation.navigate('WatchParty', { roomId })}
          />
          <GlassButton label="Voice" size="sm" variant="secondary" onPress={() => navigation.navigate('VoiceRoom', { roomId })} />
        </View>
      </ScrollView>
    </ScreenBackground>
  );
}
