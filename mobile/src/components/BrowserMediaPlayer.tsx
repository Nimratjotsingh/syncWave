import React, { forwardRef, useCallback, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { TypedWebView, type WebViewHandle } from './webview';
import {
  browserCommandScript,
  buildBrowserAdapterScript,
  parseBrowserMessage,
} from '../features/browser/adapter';
import type { YouTubeCommand } from './YouTubePlayer';

export interface BrowserPlayerHandle {
  command: (command: YouTubeCommand) => void;
}

export interface BrowserMediaPlayerProps {
  url: string;
  style?: StyleProp<ViewStyle>;
  /** Called once the page exposes playable HTML5 media. */
  onReady?: (found: boolean) => void;
  onPosition?: (position: number, duration: number) => void;
  onStateChange?: (state: 'playing' | 'paused') => void;
  onTitle?: (title: string) => void;
}

/**
 * Plays any http(s) page inside the WebView and drives its HTML5 media through
 * the cooperative adapter. Sites that keep video in a cross-origin frame or use
 * DRM expose no media; the parent screen tells the user and offers "open
 * externally" instead of pretending sync works.
 */
export const BrowserMediaPlayer = forwardRef<BrowserPlayerHandle, BrowserMediaPlayerProps>(
  function BrowserMediaPlayer({ url, style, onReady, onPosition, onStateChange, onTitle }, ref) {
    const webRef = useRef<WebViewHandle>(null);
    const readyRef = useRef(false);
    const pending = useRef<string[]>([]);
    // Stable identity: a new source object reloads the page on every render.
    const source = useMemo(() => ({ uri: url }), [url]);

    const inject = useCallback((script: string) => {
      webRef.current?.injectJavaScript(script);
    }, []);

    const flush = useCallback(() => {
      const scripts = pending.current;
      pending.current = [];
      scripts.forEach(inject);
    }, [inject]);

    useImperativeHandle(
      ref,
      () => ({
        command(command: YouTubeCommand) {
          if (command.type === 'play' || command.type === 'pause') {
            if (readyRef.current) inject(browserCommandScript(command.type));
            else pending.current.push(browserCommandScript(command.type));
            return;
          }
          if (command.type === 'seek' || command.type === 'rate') {
            const value = command.type === 'seek' ? command.position : command.rate;
            if (readyRef.current) inject(browserCommandScript(command.type, value));
            else pending.current.push(browserCommandScript(command.type, value));
          }
          // mute/volume/reload have no adapter equivalent for arbitrary pages.
        },
      }),
      [inject],
    );

    const handleMessage = useCallback(
      (event: { nativeEvent: { data: string } }) => {
        const message = parseBrowserMessage(event.nativeEvent.data);
        if (!message) return;

        if (typeof message.title === 'string' && message.title) onTitle?.(message.title);

        if (message.event === 'media-found' || typeof message.found === 'boolean') {
          if (!readyRef.current && message.found !== false) {
            readyRef.current = true;
            onReady?.(true);
            flush();
          } else if (!readyRef.current && message.event === 'media-found') {
            onReady?.(false);
          }
        }

        if (typeof message.position === 'number') {
          onPosition?.(message.position, message.duration ?? 0);
        }
        if (typeof message.paused === 'boolean') {
          onStateChange?.(message.paused ? 'paused' : 'playing');
        }
      },
      [flush, onPosition, onReady, onStateChange, onTitle],
    );

    return (
      <View style={[styles.root, style]}>
        <TypedWebView
          ref={webRef}
          source={source}
          injectedJavaScriptBeforeContentLoaded={buildBrowserAdapterScript()}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          allowsFullscreenVideo={false}
          mediaPlaybackRequiresUserAction={false}
          setSupportMultipleWindows={false}
          style={styles.web}
          containerStyle={styles.web}
          accessibilityLabel="Web video player"
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  root: { backgroundColor: '#000', overflow: 'hidden', borderRadius: 18 },
  web: { flex: 1, backgroundColor: '#000' },
});
