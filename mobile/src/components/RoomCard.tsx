import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Music, Play } from 'lucide-react-native';
import { GlassCard } from './glass/GlassCard';
import { Avatar } from './glass/Avatar';
import { useTheme } from '../theme/ThemeProvider';
import { formatRelative } from '../lib/format';
import type { Room } from '../types';

const CATEGORY_LABEL: Record<string, string> = {
  movies: 'Movies',
  tv: 'TV',
  music: 'Music',
  education: 'Learning',
  gaming: 'Gaming',
  sports: 'Sports',
  other: 'Other',
};

export function RoomCard({ room, onPress, compact }: { room: Room; onPress?: () => void; compact?: boolean }) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const media = room.currentMedia;
  const friends = room.friendsInside ?? [];

  return (
    <GlassCard onPress={onPress} padding={0} radius={radii.lg} style={{ marginBottom: 12 }}>
      <View style={{ height: compact ? 96 : 128, overflow: 'hidden', borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg }}>
        {media?.thumbnail ? (
          <Image source={{ uri: media.thumbnail }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
        ) : (
          <LinearGradient
            colors={[colors.accentSoft, 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View style={[StyleSheet.absoluteFill, styles.scrim]} />
        <View style={styles.liveRow}>
          <View
            style={[
              styles.livePill,
              { backgroundColor: room.playback?.state === 'playing' ? 'rgba(217,58,69,0.92)' : 'rgba(12,14,18,0.62)' },
            ]}
          >
            <View style={[styles.liveDot, { backgroundColor: room.playback?.state === 'playing' ? '#fff' : 'rgba(255,255,255,0.7)' }]} />
            <Text style={styles.liveText}>{room.playback?.state === 'playing' ? 'LIVE' : 'PAUSED'}</Text>
          </View>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{room.participantCount} watching</Text>
          </View>
        </View>
        <View style={styles.bottomRow}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={styles.title}>
              {room.name}
            </Text>
            <Text numberOfLines={1} style={styles.subtitle}>
              {CATEGORY_LABEL[room.category] ?? 'Room'} · {room.participantCount}/{room.maximumParticipants} · {formatRelative(room.lastActiveAt)}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.footer}>
        {media ? (
          media.mediaType === 'audio' ? (
            <Music size={13} color={colors.textMuted} />
          ) : (
            <Play size={13} color={colors.textMuted} />
          )
        ) : null}
        <Text numberOfLines={1} style={{ flex: 1, color: colors.textSecondary, fontSize: 12 }}>
          {media ? media.title : 'Nothing playing yet'}
        </Text>
        {friends.length ? (
          <View style={styles.friends}>
            {friends.slice(0, 3).map((f, index) => (
              <View key={f.id} style={{ marginLeft: index === 0 ? 0 : -10 }}>
                <Avatar uri={f.avatar} name={f.displayName} size={22} />
              </View>
            ))}
            {friends.length > 3 ? (
              <Text style={{ color: colors.textMuted, fontSize: 11, marginLeft: 4 }}>+{friends.length - 3}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(6,8,12,0.42)' },
  liveRow: { position: 'absolute', top: 10, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  countPill: { backgroundColor: 'rgba(12,14,18,0.55)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  countText: { color: '#fff', fontSize: 9, fontWeight: '600' },
  bottomRow: { position: 'absolute', left: 14, right: 14, bottom: 12, flexDirection: 'row', alignItems: 'flex-end' },
  title: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  subtitle: { color: 'rgba(255,255,255,0.78)', fontSize: 11, marginTop: 3 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 11 },
  friends: { flexDirection: 'row', alignItems: 'center' },
});
