import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../theme/ThemeProvider';
import { formatDuration } from '../lib/format';
import type { MediaItem } from '../types';

export function MediaRow({
  media,
  onPress,
  right,
  subtitle,
  compact,
}: {
  media: MediaItem;
  onPress?: () => void;
  right?: React.ReactNode;
  subtitle?: string;
  compact?: boolean;
}) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const size = compact ? 44 : 56;

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={media.title}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View
        style={{
          width: compact ? size * 1.45 : size * 1.6,
          height: size,
          borderRadius: radii.sm,
          overflow: 'hidden',
          backgroundColor: colors.skeleton,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {media.thumbnail ? (
          <Image source={{ uri: media.thumbnail }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Text style={{ color: colors.textMuted, fontSize: 18 }}>{media.mediaType === 'audio' ? '♫' : '▷'}</Text>
        )}
        {media.duration ? (
          <View style={styles.duration}>
            <Text style={styles.durationText}>{formatDuration(media.duration)}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: compact ? 13 : 14, fontWeight: '600', lineHeight: 19 }}>
          {media.title}
        </Text>
        <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12, marginTop: 3 }}>
          {subtitle ?? media.channel ?? media.artist ?? media.provider}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  duration: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  durationText: { color: '#fff', fontSize: 10, fontWeight: '600' },
});
