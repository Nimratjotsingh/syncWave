import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from './glass/GlassSurface';
import { useTheme } from '../theme/ThemeProvider';
import { useMiniPlayerStore, miniPlayerPosition } from '../store/miniPlayerStore';
import { navigate, openRoom } from '../navigation/navigationRef';
import { socketRequest } from '../realtime/socket';
import { YouTubePlayer, type YouTubePlayerHandle } from './YouTubePlayer';
import { BrowserMediaPlayer, type BrowserPlayerHandle } from './BrowserMediaPlayer';
import { formatDuration } from '../lib/format';

const BAR_HEIGHT = 62;

/**
 * In-app floating player. This is deliberately *not* native OS Picture-in-Picture
 * (that needs platform-specific player views); it keeps the room's audio alive
 * while the user browses other screens and the server stays the source of truth
 * for play/pause.
 */
export function MiniPlayer() {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const insets = useSafeAreaInsets();
  const state = useMiniPlayerStore();
  const [, setTick] = useState(0);
  const translateX = useSharedValue(0);
  const dragX = useSharedValue(0);
  const playerRef = useRef<YouTubePlayerHandle>(null);
  const browserRef = useRef<BrowserPlayerHandle>(null);

  /** Drive whichever player is mounted for the minimised room. */
  const playerCommand = (command: Parameters<YouTubePlayerHandle['command']>[0]) => {
    playerRef.current?.command(command);
    browserRef.current?.command(command);
  };

  // Keep a real player alive while minimised — the watch screen unmounts, so
  // without this the audio/video simply stops when you minimise.
  useEffect(() => {
    if (!state.visible || !state.roomId || !state.media) return;
    const elapsed = state.playing ? ((Date.now() - state.updatedAt) / 1000) * (state.rate || 1) : 0;
    playerCommand({ type: 'seek', position: Math.max(0, state.position + elapsed) });
    playerCommand({ type: state.playing ? 'play' : 'pause' });
    playerCommand({ type: 'rate', rate: state.rate });
    // Server snapshots replace updatedAt, so this also re-syncs on playback:sync.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.visible, state.media, state.playing, state.updatedAt]);

  // The watch screen's socket channel closes on minimise; stay in the room so
  // the empty-room auto-close does not end the session while audio continues.
  useEffect(() => {
    const roomId = state.roomId;
    if (!state.visible || !roomId) return;
    void socketRequest('room:join', { roomId }).catch(() => undefined);
    return () => {
      void socketRequest('room:leave', { roomId, keepMembership: true }).catch(() => undefined);
    };
  }, [state.visible, state.roomId]);

  useEffect(() => {
    if (!state.visible || !state.playing) return;
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [state.visible, state.playing]);

  const pan = Gesture.Pan()
    .onUpdate((event) => {
      dragX.value = event.translationX;
    })
    .onEnd(() => {
      translateX.value = withSpring(translateX.value + dragX.value, { damping: 20 });
      dragX.value = 0;
    });

  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value + dragX.value }] }));

  if (!state.visible || !state.media) return null;

  const position = miniPlayerPosition(state);
  const duration = state.media.duration ?? 0;
  const progress = duration > 0 ? Math.min(1, position / duration) : 0;
  const roomId = state.roomId;

  const toggle = async () => {
    if (!roomId) return;
    const next = state.togglePlay();
    try {
      await socketRequest(next ? 'playback:play' : 'playback:pause', { roomId });
    } catch {
      state.togglePlay();
    }
  };

  const expand = () => {
    if (!roomId) return;
    state.setVisible(false);
    openRoom(roomId);
  };

  const close = () => {
    state.close();
  };

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          animated,
          styles.wrap,
          { bottom: Math.max(insets.bottom, 8) + 82, left: 12, right: 12 },
        ]}
      >
        <GlassSurface variant="strong" radius={radii.lg} intensity={48} style={styles.surface} glow>
          <Pressable
            onPress={expand}
            accessibilityRole="button"
            accessibilityLabel={`Open ${state.roomName}`}
            style={styles.main}
          >
            <View style={{ width: 42, height: 42, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.skeleton }}>
              <View style={{ flex: 1 }} pointerEvents="none">
                {state.media.provider === 'youtube' && state.media.mediaId ? (
                  <YouTubePlayer
                    ref={playerRef}
                    videoId={state.media.mediaId}
                    startPosition={position}
                    autoplay={state.playing}
                    muted={false}
                    controls={false}
                    rate={state.rate}
                    style={{ flex: 1 }}
                  />
                ) : (
                  <BrowserMediaPlayer
                    ref={browserRef}
                    url={state.media.url}
                    style={{ flex: 1 }}
                    onReady={() => {
                      if (state.playing) playerCommand({ type: 'play' });
                    }}
                  />
                )}
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                {state.media.title}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                {state.roomName}
                {' · '}
                {formatDuration(position)}
                {duration ? ` / ${formatDuration(duration)}` : ''}
              </Text>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={state.playing ? 'Pause' : 'Play'}
            onPress={toggle}
            hitSlop={8}
            style={[styles.action, { backgroundColor: colors.text }]}
          >
            <Text style={{ color: colors.textInverse, fontSize: 12, fontWeight: '800' }}>
              {state.playing ? '❚❚' : '▶'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close player"
            onPress={close}
            hitSlop={8}
            style={styles.close}
          >
            <Text style={{ color: colors.textMuted, fontSize: 16, lineHeight: 18 }}>×</Text>
          </Pressable>

          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 2,
              backgroundColor: colors.border,
            }}
          >
            <View style={{ width: `${progress * 100}%`, height: 2, backgroundColor: colors.accent }} />
          </View>

          {state.syncQuality === 'offline' ? (
            <Pressable
              onPress={() => navigate('WatchParty', { roomId: roomId ?? '' })}
              style={styles.offline}
            >
              <Text style={{ color: colors.warning, fontSize: 9, fontWeight: '700' }}>OFFLINE</Text>
            </Pressable>
          ) : null}
        </GlassSurface>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', zIndex: 40 },
  surface: { overflow: 'hidden', height: BAR_HEIGHT },
  main: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 10, paddingRight: 86, flex: 1 },
  action: {
    position: 'absolute',
    right: 44,
    top: (BAR_HEIGHT - 32) / 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: { position: 'absolute', right: 12, top: (BAR_HEIGHT - 20) / 2, width: 20, height: 20, alignItems: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  offline: { position: 'absolute', top: 4, right: 60 },
});
