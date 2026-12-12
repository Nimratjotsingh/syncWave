import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { TypedWebView, type WebViewHandle } from './webview';
import { buildYouTubeEmbedHtml, YOUTUBE_WEBVIEW_ORIGIN } from '../features/youtube/embedHtml';

export type YouTubeCommand =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; position: number }
  | { type: 'rate'; rate: number }
  | { type: 'mute'; muted: boolean }
  | { type: 'volume'; volume: number }
  | { type: 'reload'; videoId: string; position?: number };

export interface YouTubePlayerHandle {
  command: (command: YouTubeCommand) => void;
}

export interface YouTubePlayerProps {
  videoId: string;
  startPosition?: number;
  autoplay?: boolean;
  muted?: boolean;
  rate?: number;
  controls?: boolean;
  style?: StyleProp<ViewStyle>;
  onReady?: (duration: number) => void;
  onStateChange?: (state: 'playing' | 'paused' | 'buffering' | 'ended') => void;
  onPosition?: (position: number, duration: number) => void;
  /** Actual quality YouTube chose; the API no longer lets apps choose one. */
  onQualityChange?: (current: string) => void;
  onError?: (reason: string) => void;
}

const QUALITY_LABELS: Record<string, string> = {
  auto: 'Auto',
  default: 'Auto',
  highres: '2160p+',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};

/** Human label for a YouTube quality level reported by the embed. */
export function qualityLabel(level: string): string {
  return QUALITY_LABELS[level] ?? level.toUpperCase();
}

/**
 * Wraps the official embed in a WebView. Commands go in through
 * `injectJavaScript` (never a custom player implementation), and the player
 * reports state back through postMessage so the room can stay in sync.
 */
export const YouTubePlayer = forwardRef<YouTubePlayerHandle, YouTubePlayerProps>(function YouTubePlayer(
  {
    videoId,
    startPosition = 0,
    autoplay = false,
    muted = true,
    rate = 1,
    controls = false,
    style,
    onReady,
    onStateChange,
    onPosition,
    onQualityChange,
    onError,
  },
  ref,
) {
  const webRef = useRef<WebViewHandle>(null);
  const readyRef = useRef(false);
  // Commands issued before the embed is ready (or while it reloads) are queued
  // here and replayed on `ready`, instead of being silently dropped.
  const pending = useRef<{ seek?: number; state?: 'play' | 'pause' }>(
    startPosition > 0 ? { seek: startPosition } : {},
  );
  const initialAutoplay = useRef(autoplay);

  const html = useMemo(
    () =>
      buildYouTubeEmbedHtml({
        videoId,
        start: startPosition,
        autoplay: initialAutoplay.current,
        muted,
        controls,
        rate,
        origin: YOUTUBE_WEBVIEW_ORIGIN,
      }),
    // Play/pause/seek/rate are sent as commands so the embed is never rebuilt
    // mid-session; rebuilding it would reload the player and drop those commands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [videoId, muted, controls],
  );

  // A new `source` object on every render makes react-native-webview reload the
  // document, which restarts the video. Keep its identity stable.
  const source = useMemo(() => ({ html, baseUrl: YOUTUBE_WEBVIEW_ORIGIN }), [html]);

  useImperativeHandle(
    ref,
    () => ({
      command(command: YouTubeCommand) {
        if (!webRef.current) return;
        // A NaN position (e.g. from a malformed snapshot) makes the embed seek
        // to zero, which looks like the video restarting.
        if (command.type === 'seek' && !Number.isFinite(command.position)) return;
        if (!readyRef.current) {
          if (command.type === 'seek') pending.current.seek = command.position;
          else if (command.type === 'play' || command.type === 'pause') {
            pending.current.state = command.type;
          }
          return;
        }
        webRef.current.injectJavaScript(
          `if (window.__syncwaveCommand) window.__syncwaveCommand(${JSON.stringify(command)}); true;`,
        );
      },
    }),
    [],
  );

  useEffect(() => {
    if (!readyRef.current) return;
    webRef.current?.injectJavaScript(
      `if (window.__syncwaveCommand) window.__syncwaveCommand(${JSON.stringify({ type: 'rate', rate })}); true;`,
    );
  }, [rate]);

  const handleMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      try {
        const data = JSON.parse(event.nativeEvent.data) as {
          source?: string;
          event?: string;
          state?: number;
          position?: number;
          duration?: number;
          quality?: string;
          reason?: string;
        };
        if (data.source !== 'youtube') return;

        if (data.event === 'ready') {
          readyRef.current = true;
          onReady?.(data.duration ?? 0);
          const queued = pending.current;
          pending.current = {};
          if (queued.seek !== undefined || queued.state) {
            setTimeout(() => {
              if (queued.seek !== undefined) {
                webRef.current?.injectJavaScript(
                  `if (window.__syncwaveCommand) window.__syncwaveCommand(${JSON.stringify({ type: 'seek', position: queued.seek })}); true;`,
                );
              }
              if (queued.state) {
                webRef.current?.injectJavaScript(
                  `if (window.__syncwaveCommand) window.__syncwaveCommand(${JSON.stringify({ type: queued.state })}); true;`,
                );
              }
            }, 120);
          }
          return;
        }

        if (data.event === 'quality') {
          onQualityChange?.(data.quality ?? 'auto');
          return;
        }

        if (data.event === 'state') {
          // YT player states: 1 playing, 2 paused, 3 buffering, 0 ended
          if (data.state === 1) onStateChange?.('playing');
          else if (data.state === 2) onStateChange?.('paused');
          else if (data.state === 3) onStateChange?.('buffering');
          else if (data.state === 0) onStateChange?.('ended');
          if (typeof data.position === 'number') onPosition?.(data.position, data.duration ?? 0);
          return;
        }

        if (data.event === 'time' && typeof data.position === 'number') {
          onPosition?.(data.position, data.duration ?? 0);
          return;
        }

        if (data.event === 'error') onError?.(data.reason ?? 'unknown');
      } catch {
        /* ignore malformed messages */
      }
    },
    [onReady, onStateChange, onPosition, onQualityChange, onError],
  );

  return (
    <View style={[styles.root, style]}>
      <TypedWebView
        ref={webRef}
        // baseUrl gives the document a real origin/Referer; without it YouTube
        // rejects the embed with player error 153 in a WebView.
        source={source}
        originWhitelist={['https://*', 'http://*']}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={false}
        mixedContentMode="never"
        onLoadStart={() => {
          // A reload creates a fresh player; wait for its `ready` before injecting.
          readyRef.current = false;
        }}
        onMessage={handleMessage}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(request) =>
          // Block navigation away from the player (e.g. tapping a video title).
          request.url.startsWith('about:') ||
          request.url.startsWith(YOUTUBE_WEBVIEW_ORIGIN) ||
          request.url.includes('youtube')
        }
        style={styles.web}
        containerStyle={styles.web}
        accessibilityLabel="YouTube video player"
      />
    </View>
  );
});

const styles = StyleSheet.create({
  root: { backgroundColor: '#000', overflow: 'hidden', borderRadius: 18 },
  web: { flex: 1, backgroundColor: '#000' },
});
