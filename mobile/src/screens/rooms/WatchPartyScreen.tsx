import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Image } from 'expo-image';
import {
  Gauge,
  ListVideo,
  Maximize,
  Mic,
  Minimize,
  Monitor,
  Music,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  SmilePlus,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassSurface } from '../../components/glass/GlassSurface';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassModal } from '../../components/glass/GlassModal';
import { GlassBottomSheet } from '../../components/glass/GlassBottomSheet';
import { Avatar } from '../../components/glass/Avatar';
import { EmptyState } from '../../components/glass/EmptyState';
import { ScreenBackground } from '../../components/glass/ScreenBackground';
import { YouTubePlayer, qualityLabel, type YouTubePlayerHandle } from '../../components/YouTubePlayer';
import { BrowserMediaPlayer, type BrowserPlayerHandle } from '../../components/BrowserMediaPlayer';
import { ReactionOverlay } from '../../components/ReactionOverlay';
import { FullScreenEmoji } from '../../components/FullScreenEmoji';
import { ConnectionBanner } from '../../components/ConnectionBanner';
import { SeekBar } from '../../components/SeekBar';
import { decideDrift } from '../../features/sync/drift';
import { QueueSheet } from '../../components/QueueSheet';
import { MessageBubble } from '../../components/MessageBubble';
import { useRoomSync } from '../../hooks/useRoomSync';
import { roomApi, queueApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useRoomStore } from '../../store/roomStore';
import { useAuthStore } from '../../store/authStore';
import { getSocket, socketEmit } from '../../realtime/socket';
import { useTheme } from '../../theme/ThemeProvider';
import { formatDuration } from '../../lib/format';
import { EmojiPicker, QUICK_REACTIONS } from '../../components/EmojiPicker';
import { useConnectionStatus } from '../../hooks/useConnectionStatus';
import type { RootStackParamList } from '../../navigation/types';
import type { MediaItem, Message } from '../../types';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
/** Paused rooms only re-seek on a gap this large. */
const PAUSED_SEEK_THRESHOLD = 3;

export function WatchPartyScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'WatchParty'>) {
  const { roomId } = route.params;
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const sync = useRoomSync(roomId);
  const room = sync.room;
  const playback = sync.playback;

  const playerRef = useRef<YouTubePlayerHandle>(null);
  const browserRef = useRef<BrowserPlayerHandle>(null);
  const lastPosition = useRef(0);
  const playerPlaying = useRef(false);
  const lastRevision = useRef(-1);
  const driftSamples = useRef(0);
  const lastCorrectionAt = useRef(0);
  const chatRef = useRef<ScrollViewInstance>(null);
  // Users we already announced as gone, so a flapping socket does not spam chat.
  const offlinePresence = useRef<Set<string>>(new Set());
  const noticeSeq = useRef(0);

  const [liveMessages, setLiveMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [endedNotice, setEndedNotice] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [browserFound, setBrowserFound] = useState<boolean | null>(null);
  // Media metadata often has no duration (or a stale one) for YouTube items.
  // The player reports the real duration with every position update, so use it
  // for the seek bar instead of showing 0:00 and disabling seeking.
  const [playerDuration, setPlayerDuration] = useState(0);
  // YouTube chooses the resolution itself; we only surface what it reports.
  const [currentQuality, setCurrentQuality] = useState('auto');
  const [qualityOpen, setQualityOpen] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [bigEmoji, setBigEmoji] = useState<{ emoji: string; key: number } | null>(null);
  const connection = useConnectionStatus();
  const onlineIds = useRoomStore((s) => s.onlineIds);

  /** Send a playback command to whichever player is mounted. */
  const playerCommand = useCallback((command: Parameters<YouTubePlayerHandle['command']>[0]) => {
    playerRef.current?.command(command);
    browserRef.current?.command(command);
  }, []);

  const noteDuration = useCallback((value: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    setPlayerDuration((current) => (Math.abs(current - value) > 0.5 ? value : current));
  }, []);

  const enterFullscreen = async () => {
    try {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    } catch {
      /* orientation is best-effort (e.g. iOS may ignore it) */
    }
    setFullscreen(true);
  };

  const exitFullscreen = async () => {
    setFullscreen(false);
    try {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    } catch {
      /* noop */
    }
  };

  // The full-screen emoji clears itself after its burst animation.
  useEffect(() => {
    if (!bigEmoji) return;
    const timer = setTimeout(() => setBigEmoji(null), 1600);
    return () => clearTimeout(timer);
  }, [bigEmoji]);

  // Android back exits fullscreen instead of leaving the room.
  useEffect(() => {
    if (!fullscreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void exitFullscreen();
      return true;
    });
    return () => sub.remove();
  }, [fullscreen]);

  // Leaving the room must never leave the app stuck in landscape.
  useEffect(
    () => () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
    },
    [],
  );

  const isHost = Boolean(room && user && room.ownerId === user.id);
  const isModerator = room?.viewerRole === 'moderator';
  const canControl = Boolean(isHost || isModerator || room?.roomPermissions.everyoneControls);
  const canManageQueue = Boolean(isHost || isModerator || !room?.roomPermissions.hostOnlyQueueManagement);

  const media: MediaItem | null = playback?.media ?? room?.currentMedia ?? null;
  const isYouTube = media?.provider === 'youtube';
  const isAudio = media?.mediaType === 'audio';
  // Prefer the player's own duration; metadata may be missing for embeds.
  const knownDuration = playerDuration > 0 ? playerDuration : (playback?.media?.duration ?? 0);

  // A new media item starts with an unknown browser-adapter capability and a
  // fresh player, so carry no position or play state over from the old one.
  useEffect(() => {
    setBrowserFound(null);
    playerPlaying.current = false;
    lastPosition.current = 0;
    setCurrentQuality('auto');
    setPlayerDuration(0);
  }, [media?.mediaId]);

  // The player reports positions into a ref (no render), so give the seek bar a
  // once-a-second render while something is loaded.
  const [, setProgressTick] = useState(0);
  useEffect(() => {
    if (!media) return;
    const timer = setInterval(() => setProgressTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [media]);

  const messagesQuery = useQuery({
    queryKey: ['room-messages', roomId],
    queryFn: () => roomApi.messages(roomId),
    staleTime: 5_000,
  });

  const queueQuery = useQuery({ queryKey: qk.queue(roomId), queryFn: () => queueApi.list(roomId) });

  useEffect(() => {
    if (queueQuery.data) useRoomStore.getState().setQueue(queueQuery.data.items);
  }, [queueQuery.data]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onMessage = (message: Message) => {
      if (message.conversationId && message.conversationId !== roomId) return;
      setLiveMessages((current) => (current.some((m) => m.id === message.id) ? current : [...current, message]));
      setTimeout(() => chatRef.current?.scrollToEnd({ animated: true }), 80);
    };
    const onEnded = (payload: { roomId: string }) => {
      if (payload.roomId === roomId) setEndedNotice(true);
    };
    const pushPresenceNotice = (userId: string, content: string) => {
      noticeSeq.current += 1;
      setLiveMessages((current) => [
        ...current,
        {
          id: `presence-${userId}-${noticeSeq.current}`,
          conversationId: roomId,
          sender: { id: userId, username: '', displayName: 'System' },
          messageType: 'system',
          content,
          reactions: [],
          deliveredTo: [],
          readBy: [],
          pinned: false,
          deleted: false,
          createdAt: new Date().toISOString(),
        },
      ]);
    };
    // Joining membership is announced (and persisted) by the server. Presence
    // only covers drops and returns: a closed app never calls room:leave, and
    // it must announce the exit once plus the return when they come back.
    const onPresence = (payload: { roomId: string; userId: string; online: boolean }) => {
      if (payload.roomId !== roomId) return;
      if (payload.userId === useAuthStore.getState().user?.id) return;
      const member = useRoomStore.getState().members.find((m) => m.userId === payload.userId);
      const name = member?.displayName ?? member?.username ?? 'Someone';
      if (!payload.online) {
        if (offlinePresence.current.has(payload.userId)) return;
        offlinePresence.current.add(payload.userId);
        pushPresenceNotice(payload.userId, `${name} left the room`);
        return;
      }
      if (!offlinePresence.current.delete(payload.userId)) return;
      pushPresenceNotice(payload.userId, `${name} joined the room`);
    };
    socket.on('room:message', onMessage);
    socket.on('room:ended', onEnded);
    socket.on('room:presence', onPresence);
    return () => {
      socket.off('room:message', onMessage);
      socket.off('room:ended', onEnded);
      socket.off('room:presence', onPresence);
    };
  }, [roomId]);

  /** Apply authoritative snapshots to the embed, once per revision. */
  useEffect(() => {
    if (!media || !playback) return;
    if (lastRevision.current === playback.revision) return;
    lastRevision.current = playback.revision;
    driftSamples.current = 0;
    const position = sync.expectedPosition();
    playerCommand({ type: 'seek', position });
    playerCommand({ type: 'rate', rate: playback.rate });
    playerCommand({ type: playback.state === 'playing' ? 'play' : 'pause' });
  }, [playback, media, sync]);

  /** Local drift correction. The server is asked only when it matters. */
  useEffect(() => {
    const timer = setInterval(() => {
      const current = useRoomStore.getState().playback;
      if (!current) return;
      const expected = sync.expectedPosition();

      // The room is paused: make sure the player really is paused and parked at
      // the authoritative position (a missed command must not keep it running).
      if (current.state === 'paused') {
        driftSamples.current = 0;
        if (playerPlaying.current) playerCommand({ type: 'pause' });
        if (Math.abs(lastPosition.current - expected) > PAUSED_SEEK_THRESHOLD) {
          playerCommand({ type: 'seek', position: expected });
        }
        return;
      }

      const actual = lastPosition.current;
      const decision = decideDrift({
        drift: Math.abs(actual - expected),
        playing: playerPlaying.current,
        samples: driftSamples.current,
        sinceCorrectionMs: Date.now() - lastCorrectionAt.current,
      });
      driftSamples.current = decision.samples;

      if (decision.action === 'ok') {
        useRoomStore.getState().markSynced();
        return;
      }
      useRoomStore.getState().setSyncQuality('drifting');
      if (decision.action === 'wait') return;

      lastCorrectionAt.current = Date.now();
      playerCommand({ type: 'seek', position: expected });
      // Telemetry only: the seek above already used the server-derived position,
      // so a suggested position would only cause a second seek.
      void sync.reportPosition(actual);
    }, 3000);
    return () => clearInterval(timer);
  }, [sync.expectedPosition, sync.reportPosition]);

  const toggle = useCallback(async () => {
    if (!canControl) return;
    try {
      // No client position: the server derives it from the room clock, so all
      // clients land on the same frame instead of the host's stale reading.
      if (playback?.state === 'playing') await sync.pause();
      else await sync.play();
    } catch (err) {
      Alert.alert('Playback unchanged', (err as Error).message);
    }
  }, [canControl, playback?.state, sync]);

  /** Room-wide seek; the server is authoritative, so every client follows. */
  const seekTo = async (target: number) => {
    if (!canControl) return;
    const position = Math.max(0, target);
    // Move the local reading first so the drift loop does not pull the player
    // back while the seek round-trip is in flight.
    lastPosition.current = position;
    lastCorrectionAt.current = Date.now();
    try {
      await sync.seek(position);
    } catch (err) {
      Alert.alert('Could not seek', (err as Error).message);
    }
  };

  const seekBy = (delta: number) => seekTo(lastPosition.current + delta);

  const cycleSpeed = async () => {
    if (!canControl) return;
    const index = SPEEDS.indexOf(playback?.rate ?? 1);
    const next = SPEEDS[(index + 1) % SPEEDS.length] ?? 1;
    try {
      await sync.changeSpeed(next);
    } catch (err) {
      Alert.alert('Could not change speed', (err as Error).message);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setDraft('');
    setSending(true);
    try {
      const saved = await roomApi.sendMessage(roomId, { content: text, messageType: 'text' });
      setLiveMessages((current) => (current.some((m) => m.id === saved.id) ? current : [...current, saved]));
      setTimeout(() => chatRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setDraft(text);
      Alert.alert('Message not sent', (err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const react = (emoji: string) => {
    setShowEmoji(false);
    setBigEmoji({ emoji, key: Date.now() });
    socketEmit('reaction:send', { roomId, emoji });
  };

  const messages = [...(messagesQuery.data?.items ?? []), ...liveMessages].filter(
    (message, index, list) => list.findIndex((candidate) => candidate.id === message.id) === index,
  );
  const memberList = room?.members ?? [];
  const watchingCount = onlineIds.length || memberList.length || room?.participantCount || 0;
  const syncLabel =
    sync.syncQuality === 'synced'
      ? 'In sync'
      : sync.syncQuality === 'drifting'
        ? 'Re-syncing'
        : sync.syncQuality === 'reconnecting'
          ? 'Reconnecting'
          : 'Offline';

  /**
   * One player node, rendered inline or fullscreen (same instance, restyled).
   * Touch events are disabled, so nobody can use the site's own controls (the
   * room buttons are the only way to play, pause or seek).
   */
  const renderPlayer = () =>
    isYouTube && media?.mediaId ? (
      <View pointerEvents="none" style={{ flex: 1 }}>
        <YouTubePlayer
          ref={playerRef}
          videoId={media.mediaId}
          startPosition={playback?.position ?? 0}
          autoplay={playback?.state === 'playing'}
          // Also runs after a WebView reload: pick the room up where it is
          // instead of restarting at the beginning.
          onReady={(duration) => {
            noteDuration(duration);
            playerCommand({ type: 'seek', position: sync.expectedPosition() });
          }}
          muted={false}
          controls={false}
          rate={playback?.rate ?? 1}
          onQualityChange={(current) => setCurrentQuality(current)}
          style={{ flex: 1 }}
          onPosition={(position, duration) => {
            lastPosition.current = position;
            noteDuration(duration);
          }}
          onStateChange={(state) => {
            playerPlaying.current = state === 'playing';
            if (!canControl) return;
            if (state === 'ended') {
              // Hand over to the queue when a host's video finishes.
              void queueApi.next(roomId).catch(() => undefined);
            }
          }}
          onError={(reason) => {
            Alert.alert(
              'Video cannot play here',
              `YouTube refused the embed (${reason}). This usually means the owner disabled embedding or the video is age-restricted.`,
              [{ text: 'Open on YouTube', onPress: () => void Linking.openURL(media.url) }, { text: 'OK' }],
            );
          }}
        />
      </View>
    ) : media?.url ? (
      <View pointerEvents="none" style={{ flex: 1 }}>
        <BrowserMediaPlayer
          ref={browserRef}
          url={media.url}
          onReady={(found) => {
            setBrowserFound(found);
            if (!found) return;
            playerCommand({ type: 'seek', position: sync.expectedPosition() });
            if (playback?.state === 'playing') playerCommand({ type: 'play' });
          }}
          onStateChange={(state) => {
            playerPlaying.current = state === 'playing';
          }}
          onPosition={(position, duration) => {
            lastPosition.current = position;
            noteDuration(duration);
          }}
        />
      </View>
    ) : null;

  if (endedNotice || room?.endedAt) {
    return (
      <ScreenBackground>
        <GlassHeader title={room?.name ?? 'Room'} onBack={() => navigation.goBack()} />
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState
            icon={<X size={22} color={colors.textMuted} />}
            title="This room has ended"
            body="The host closed the session. Your chat history for the room is still saved on the server."
            actionLabel="Back to watch"
            onAction={() => navigation.navigate('Main')}
          />
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <GlassHeader
          title={room?.name ?? 'Watch party'}
          subtitle={`${watchingCount} watching · ${syncLabel}`}
          onBack={() => navigation.goBack()}
          right={
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
              <Pressable onPress={() => navigation.navigate('RoomInvite', { roomId, roomCode: room?.roomCode })} hitSlop={8}>
                <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>Invite</Text>
              </Pressable>
              <Pressable onPress={() => navigation.navigate('RoomSettings', { roomId })} hitSlop={8} accessibilityLabel="Room settings">
                <Settings size={18} color={colors.textSecondary} />
              </Pressable>
            </View>
          }
        />

        <ConnectionBanner status={connection} />

        {/* The player lives outside the ScrollView: entering fullscreen only
            changes its style, so the same WebView keeps playing without a reload. */}
        {media ? (
          <View
            style={
              fullscreen
                ? styles.fullscreenPlayer
                : isAudio
                  ? styles.offscreenPlayer
                  : styles.inlinePlayer
            }
          >
            {renderPlayer()}
            {!isYouTube && browserFound === false && !fullscreen ? (
              <Pressable
                onPress={() => void Linking.openURL(media.url)}
                style={styles.browserNotice}
              >
                <Text style={{ color: '#fff', fontSize: 11, textAlign: 'center' }}>
                  This site's video can't be synced in-app. Tap to open it in the browser.
                </Text>
              </Pressable>
            ) : null}
            {fullscreen ? (
              <View
                style={[
                  styles.fullscreenControls,
                  {
                    paddingLeft: 20 + insets.left,
                    paddingRight: 20 + insets.right,
                    paddingBottom: 14 + insets.bottom,
                  },
                ]}
              >
                <SeekBar
                  position={lastPosition.current}
                  duration={knownDuration}
                  enabled={canControl}
                  onSeek={(position) => void seekTo(position)}
                  dark
                />
                <View style={styles.fullscreenRow}>
                <Pressable
                  onPress={toggle}
                  disabled={!canControl}
                  accessibilityLabel={playback?.state === 'playing' ? 'Pause for everyone' : 'Play for everyone'}
                  style={styles.fullscreenPlay}
                >
                  {playback?.state === 'playing' ? (
                    <Pause size={20} color="#fff" fill="#fff" />
                  ) : (
                    <Play size={20} color="#fff" fill="#fff" style={{ marginLeft: 2 }} />
                  )}
                </Pressable>
                <Pressable
                  onPress={() => void seekBy(-10)}
                  disabled={!canControl}
                  hitSlop={8}
                  accessibilityLabel="Back 10 seconds"
                  style={styles.fullscreenSeek}
                >
                  <RotateCcw size={18} color="#fff" />
                  <Text style={styles.fullscreenSeekText}>10</Text>
                </Pressable>
                <Pressable
                  onPress={() => void seekBy(10)}
                  disabled={!canControl}
                  hitSlop={8}
                  accessibilityLabel="Forward 10 seconds"
                  style={styles.fullscreenSeek}
                >
                  <RotateCw size={18} color="#fff" />
                  <Text style={styles.fullscreenSeekText}>10</Text>
                </Pressable>
                <View style={{ flex: 1 }} />
                {isYouTube ? (
                  <Pressable onPress={() => setQualityOpen(true)} hitSlop={8} accessibilityLabel="Video quality">
                    <Monitor size={18} color="#fff" />
                  </Pressable>
                ) : null}
                <Pressable onPress={cycleSpeed} disabled={!canControl} hitSlop={8} accessibilityLabel="Playback speed">
                  <View style={styles.fullscreenSeek}>
                    <Gauge size={17} color="#fff" />
                    <Text style={styles.fullscreenSeekText}>{playback?.rate ?? 1}×</Text>
                  </View>
                </Pressable>
                <Pressable onPress={() => void exitFullscreen()} hitSlop={8} accessibilityLabel="Exit fullscreen">
                  <X size={20} color="#fff" />
                </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 18 }}
          keyboardShouldPersistTaps="handled"
        >
          {media ? (
            <View>
              {isAudio ? (
                <GlassCard padding={16} style={{ marginBottom: 6 }}>
                  <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                    <View
                      style={{
                        width: 92,
                        height: 92,
                        borderRadius: radii.lg,
                        overflow: 'hidden',
                        backgroundColor: colors.skeleton,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {media.thumbnail ? (
                        <Image source={{ uri: media.thumbnail }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : (
                        <Music size={30} color={colors.accent} />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
                        {media.title}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
                        {media.channel ?? media.artist ?? 'Audio'} · {formatDuration(lastPosition.current)}
                        {knownDuration ? ` / ${formatDuration(knownDuration)}` : ''}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 4, marginTop: 10, alignItems: 'flex-end', height: 18 }}>
                        {[7, 12, 9, 16, 11, 18, 8, 14, 6, 12].map((height, index) => (
                          <View
                            key={index}
                            style={{
                              width: 3,
                              height,
                              borderRadius: 2,
                              backgroundColor: playback?.state === 'playing' ? colors.accent : colors.border,
                              opacity: 0.4 + (index % 4) * 0.16,
                            }}
                          />
                        ))}
                      </View>
                      <GlassButton
                        label="Listening view"
                        size="sm"
                        variant="secondary"
                        onPress={() => navigation.navigate('ListenTogether', { roomId })}
                      />
                    </View>
                  </View>
                </GlassCard>
              ) : null}

            </View>
          ) : (
            <GlassCard style={{ marginBottom: 8 }}>
              <EmptyState
                compact
                icon={<Play size={20} color={colors.textMuted} />}
                title="Nothing playing yet"
                body={canControl ? 'Pick a video or add one to the queue.' : 'Waiting for the host to start something.'}
                actionLabel={canControl ? 'Choose media' : undefined}
                onAction={canControl ? () => navigation.navigate('YouTubeDiscovery', { roomId }) : undefined}
              />
            </GlassCard>
          )}

          <GlassSurface variant="subtle" radius={radii.md} style={{ marginTop: 10, overflow: 'hidden' }}>
            <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
              <SeekBar
                position={lastPosition.current}
                duration={knownDuration}
                enabled={canControl}
                onSeek={(position) => void seekTo(position)}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pressable
                  onPress={toggle}
                  disabled={!canControl}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: canControl ? colors.text : colors.border,
                  }}
                  accessibilityLabel={playback?.state === 'playing' ? 'Pause for everyone' : 'Play for everyone'}
                >
                  {playback?.state === 'playing' ? (
                    <Pause size={18} color={colors.textInverse} fill={colors.textInverse} />
                  ) : (
                    <Play size={18} color={colors.textInverse} fill={colors.textInverse} style={{ marginLeft: 2 }} />
                  )}
                </Pressable>

                <Pressable
                  onPress={() => void seekBy(-10)}
                  disabled={!canControl}
                  hitSlop={6}
                  accessibilityLabel="Back 10 seconds"
                  style={styles.seekButton}
                >
                  <RotateCcw size={15} color={canControl ? colors.text : colors.textMuted} />
                  <Text style={{ color: canControl ? colors.text : colors.textMuted, fontSize: 9, fontWeight: '700' }}>10</Text>
                </Pressable>
                <Pressable
                  onPress={() => void seekBy(10)}
                  disabled={!canControl}
                  hitSlop={6}
                  accessibilityLabel="Forward 10 seconds"
                  style={styles.seekButton}
                >
                  <RotateCw size={15} color={canControl ? colors.text : colors.textMuted} />
                  <Text style={{ color: canControl ? colors.text : colors.textMuted, fontSize: 9, fontWeight: '700' }}>10</Text>
                </Pressable>

                <View style={{ flex: 1 }} />

                {isYouTube ? (
                  <Pressable
                    onPress={() => setQualityOpen(true)}
                    hitSlop={6}
                    accessibilityLabel="Video quality information"
                  >
                    <Monitor size={15} color={colors.textSecondary} />
                  </Pressable>
                ) : null}
                <Pressable onPress={cycleSpeed} disabled={!canControl} hitSlop={6} accessibilityLabel="Playback speed">
                  <View style={styles.seekButton}>
                    <Gauge size={14} color={colors.textSecondary} />
                    <Text style={{ color: colors.textSecondary, fontSize: 9, fontWeight: '700' }}>{playback?.rate ?? 1}×</Text>
                  </View>
                </Pressable>
                <Pressable onPress={() => setQueueOpen(true)} hitSlop={6} accessibilityLabel="Open queue">
                  <ListVideo size={17} color={colors.textSecondary} />
                </Pressable>
                <Pressable
                  onPress={() => navigation.navigate('VoiceRoom', { roomId })}
                  hitSlop={6}
                  accessibilityLabel="Voice room"
                >
                  <Mic size={17} color={colors.textSecondary} />
                </Pressable>
                <Pressable onPress={() => void enterFullscreen()} hitSlop={6} accessibilityLabel="Fullscreen in landscape">
                  <Maximize size={17} color={colors.textSecondary} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    sync.minimize();
                    navigation.goBack();
                  }}
                  hitSlop={6}
                  accessibilityLabel="Minimize player"
                >
                  <Minimize size={17} color={colors.textSecondary} />
                </Pressable>
              </View>

              {!canControl ? (
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                  Only the host and moderators control playback in this room.
                </Text>
              ) : null}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                  {syncLabel}
                  {' · '}
                  {formatDuration(lastPosition.current)}
                  {knownDuration ? ` / ${formatDuration(knownDuration)}` : ''}
                </Text>
                <View style={{ flex: 1 }} />
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>rev {playback?.revision ?? 0}</Text>
              </View>
            </View>
          </GlassSurface>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {memberList.slice(0, 12).map((member) => (
                <View key={member.userId} style={{ alignItems: 'center', width: 46 }}>
                  <Avatar
                    uri={member.avatar}
                    name={member.displayName ?? member.username ?? '?'}
                    size={34}
                    online={onlineIds.includes(member.userId)}
                    ring={member.userId === room?.ownerId}
                  />
                  <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 8, marginTop: 3, width: 44, textAlign: 'center' }}>
                    {member.userId === user?.id ? 'You' : (member.displayName ?? member.username ?? '')}
                  </Text>
                </View>
              ))}
            </ScrollView>
            {room && memberList.length > 12 ? (
              <Text style={{ color: colors.textMuted, fontSize: 10 }}>+{memberList.length - 12}</Text>
            ) : null}
          </View>

          {!room && sync.loading ? (
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 12 }}>Connecting to the room…</Text>
          ) : null}
          {sync.error ? (
            <GlassCard style={{ marginTop: 12 }}>
              <Text style={{ color: colors.danger, fontSize: 12 }}>
                {(sync.error as Error).message || 'Could not load this room.'}
              </Text>
            </GlassCard>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 6, marginTop: 14, marginBottom: 6 }}>
            {QUICK_REACTIONS.slice(0, 6).map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => react(emoji)}
                style={({ pressed }) => ({
                  width: 38,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? colors.glassStrong : colors.glassSubtle,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                })}
                accessibilityLabel={`React with ${emoji}`}
              >
                <Text style={{ fontSize: 16 }}>{emoji}</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => setShowEmoji(true)}
              style={({ pressed }) => ({
                width: 38,
                height: 34,
                borderRadius: 17,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? colors.glassStrong : colors.glassSubtle,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              })}
              accessibilityLabel="Open emoji picker"
            >
              <SmilePlus size={17} color={colors.textSecondary} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <GlassButton label="Queue" size="sm" variant="secondary" onPress={() => setQueueOpen(true)} />
            {canControl ? (
              <GlassButton label="Add" size="sm" onPress={() => navigation.navigate('YouTubeDiscovery', { roomId })} />
            ) : null}
          </View>

          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 10, marginBottom: 6 }}>
            ROOM CHAT
          </Text>

          <ScrollView
            ref={chatRef}
            nestedScrollEnabled
            style={{ maxHeight: 340 }}
            contentContainerStyle={{ paddingBottom: 6 }}
            keyboardShouldPersistTaps="handled"
          >
            {messages.length ? (
              messages.map((message) =>
                message.messageType === 'system' ? (
                  <Text
                    key={message.id}
                    style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center', marginVertical: 8 }}
                  >
                    {message.content}
                  </Text>
                ) : (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    mine={message.sender.id === user?.id}
                    showSender={message.sender.id !== user?.id}
                    onLongPress={() => {
                      socketEmit('room:reaction-typing', { roomId });
                    }}
                  />
                ),
              )
            ) : (
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>No messages yet. Say something while it plays.</Text>
            )}
          </ScrollView>

          <Text style={{ color: colors.textMuted, fontSize: 10, textAlign: 'center', marginTop: 10 }}>
            {isHost
              ? 'You are the host.'
              : isModerator
                ? 'You are a moderator.'
                : `Host controls: ${room?.roomPermissions.everyoneControls ? 'everyone' : 'host only'}`}
          </Text>
        </ScrollView>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 12,
            paddingVertical: 8,
            backgroundColor: colors.tabBar,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.border,
          }}
        >
          <View
            style={{
              flex: 1,
              height: 40,
              borderRadius: radii.pill,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
              backgroundColor: colors.inputBackground,
              paddingHorizontal: 14,
              justifyContent: 'center',
            }}
          >
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Message the room"
              placeholderTextColor={colors.textMuted}
              style={{ color: colors.text, fontSize: 14 }}
              onSubmitEditing={send}
              returnKeyType="send"
              maxLength={2000}
            />
          </View>
          <GlassButton label="Send" size="sm" onPress={send} loading={sending} disabled={!draft.trim()} />
        </View>
      </KeyboardAvoidingView>

      <ReactionOverlay />

      {bigEmoji ? <FullScreenEmoji key={bigEmoji.key} emoji={bigEmoji.emoji} /> : null}

      <GlassBottomSheet
        visible={showEmoji}
        onClose={() => setShowEmoji(false)}
        title="Send a reaction"
        heightRatio={0.6}
      >
        <View style={{ flex: 1, paddingHorizontal: 20, paddingBottom: 20 }}>
          <EmojiPicker onSelect={react} columns={7} />
        </View>
      </GlassBottomSheet>

      <QueueSheet visible={queueOpen} onClose={() => setQueueOpen(false)} roomId={roomId} canManage={canManageQueue} />

      <GlassModal
        visible={qualityOpen}
        onClose={() => setQualityOpen(false)}
        title="Video quality"
        description="YouTube chooses the resolution automatically for embedded videos. Its player API no longer lets apps force a quality level."
        cancelLabel="Close"
      >
        <View style={{ gap: 12 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
            Currently playing at {qualityLabel(currentQuality)}.
          </Text>
          {media?.url ? (
            <GlassButton
              label="Open on YouTube"
              variant="secondary"
              fullWidth
              onPress={() => {
                setQualityOpen(false);
                void Linking.openURL(media.url);
              }}
            />
          ) : null}
          <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16 }}>
            On YouTube, use the player's settings gear to choose a resolution. Leaving the app ends the
            synchronised room view.
          </Text>
        </View>
      </GlassModal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  inlinePlayer: {
    aspectRatio: 16 / 9,
    marginHorizontal: 14,
    marginTop: 8,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  offscreenPlayer: { position: 'absolute', width: 320, height: 180, left: -1000, opacity: 0 },
  fullscreenPlayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
    elevation: 50,
    backgroundColor: '#000',
  },
  fullscreenControls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  fullscreenRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  fullscreenPlay: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  fullscreenText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  fullscreenSeek: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  fullscreenSeekText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  seekButton: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  browserNotice: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
});
