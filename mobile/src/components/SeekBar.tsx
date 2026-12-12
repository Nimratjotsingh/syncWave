import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { formatDuration } from '../lib/format';

export interface SeekBarProps {
  position: number;
  duration: number;
  enabled: boolean;
  /** Called once when the user releases the bar, with seconds. */
  onSeek: (position: number) => void;
  /** Light-on-dark styling for the fullscreen player. */
  dark?: boolean;
}

/**
 * Draggable playback bar. Seeking is a room command, so the release position is
 * sent to the server and every participant lands on the same frame. While the
 * thumb is held the bar previews locally and nothing is sent.
 */
export function SeekBar({ position, duration, enabled, onSeek, dark }: SeekBarProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [preview, setPreview] = useState<number | null>(null);

  const widthRef = useRef(0);
  // Page X of the track, fixed when a drag starts. `locationX` is unreliable
  // during move events, so absolute pointer positions are mapped against it.
  const pageXRef = useRef(0);
  const previewRef = useRef<number | null>(null);
  const enabledRef = useRef(enabled);
  const durationRef = useRef(duration);
  const onSeekRef = useRef(onSeek);
  enabledRef.current = enabled;
  durationRef.current = duration;
  onSeekRef.current = onSeek;

  const responder = useMemo(() => {
    const seekable = () => enabledRef.current && durationRef.current > 0 && widthRef.current > 0;
    const moveTo = (x: number) => {
      const ratio = Math.max(0, Math.min(1, x / widthRef.current));
      const value = ratio * durationRef.current;
      previewRef.current = value;
      setPreview(value);
    };
    const finish = (commit: boolean) => {
      const value = previewRef.current;
      previewRef.current = null;
      setPreview(null);
      if (commit && value !== null) onSeekRef.current(value);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: seekable,
      onStartShouldSetPanResponderCapture: seekable,
      onMoveShouldSetPanResponder: seekable,
      onMoveShouldSetPanResponderCapture: seekable,
      onPanResponderGrant: (event) => {
        const { pageX, locationX } = event.nativeEvent;
        pageXRef.current = pageX - locationX;
        moveTo(locationX);
      },
      onPanResponderMove: (event) => moveTo(event.nativeEvent.pageX - pageXRef.current),
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(false),
      onPanResponderTerminationRequest: () => false,
    });
  }, []);

  const seekable = enabled && duration > 0;
  const shown = preview ?? position;
  const safeDuration = duration > 0 ? duration : 0;
  const ratio = safeDuration > 0 ? Math.max(0, Math.min(1, shown / safeDuration)) : 0;
  const timeColor = dark ? 'rgba(255,255,255,0.85)' : colors.textMuted;
  const trackColor = dark ? 'rgba(255,255,255,0.28)' : colors.border;
  const fillColor = dark ? '#fff' : colors.accent;

  return (
    <View style={styles.root}>
      <Text style={[styles.time, { color: timeColor }]}>{formatDuration(shown)}</Text>
      <View
        onLayout={(event) => {
          widthRef.current = event.nativeEvent.layout.width;
        }}
        style={styles.touch}
        {...responder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel="Seek video"
        accessibilityValue={{ min: 0, max: Math.round(safeDuration), now: Math.round(shown) }}
      >
        <View pointerEvents="none" style={[styles.track, { backgroundColor: trackColor }]}>
          <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: fillColor }]} />
          {seekable ? (
            <View style={[styles.knob, { left: `${ratio * 100}%`, backgroundColor: fillColor }]} />
          ) : null}
        </View>
      </View>
      <Text style={[styles.time, { color: timeColor }]}>{formatDuration(safeDuration)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  time: { fontSize: 10, fontVariant: ['tabular-nums'], minWidth: 34, textAlign: 'center' },
  touch: { flex: 1, height: 28, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'visible' },
  fill: { height: 4, borderRadius: 2 },
  knob: {
    position: 'absolute',
    top: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
  },
});
