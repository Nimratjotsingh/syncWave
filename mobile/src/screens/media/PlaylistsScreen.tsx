import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassModal } from '../../components/glass/GlassModal';
import { GlassChip } from '../../components/glass/GlassChip';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { mediaApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import { formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';

export function PlaylistsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Playlists'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'friends' | 'public'>('private');
  const [busy, setBusy] = useState(false);

  const playlists = useQuery({ queryKey: qk.playlists(), queryFn: () => mediaApi.playlists() });

  const create = async () => {
    if (name.trim().length < 2) return;
    setBusy(true);
    try {
      const playlist = await mediaApi.createPlaylist(name.trim(), visibility);
      void client.invalidateQueries({ queryKey: qk.playlists() });
      setCreating(false);
      setName('');
      navigation.navigate('Playlist', { playlistId: playlist.id });
    } catch (err) {
      Alert.alert('Could not create playlist', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Playlists"
          onBack={() => navigation.goBack()}
          right={
            <Pressable onPress={() => setCreating(true)} hitSlop={8} accessibilityLabel="Create playlist">
              <Text style={{ color: colors.accent, fontSize: 20 }}>＋</Text>
            </Pressable>
          }
        />
      }
      scroll
    >
      {playlists.isLoading ? (
        <SkeletonList count={5} height={64} />
      ) : playlists.data?.items.length ? (
        <GlassCard padding={8}>
          {playlists.data.items.map((playlist) => (
            <Pressable
              key={playlist.id}
              onPress={() => navigation.navigate('Playlist', { playlistId: playlist.id })}
              style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                <View
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.accentSoft,
                  }}
                >
                  <Text style={{ color: colors.accent, fontSize: 18 }}>♫</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
                    {playlist.name}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                    {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'} · {playlist.visibility} ·{' '}
                    {formatRelative(playlist.updatedAt)} ago
                  </Text>
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 16 }}>›</Text>
              </View>
            </Pressable>
          ))}
        </GlassCard>
      ) : (
        <EmptyState
          icon="♫"
          title="No playlists yet"
          body="Group tracks you want to watch or listen to later, then play a playlist in any room."
          actionLabel="Create a playlist"
          onAction={() => setCreating(true)}
        />
      )}

      <GlassModal
        visible={creating}
        onClose={() => setCreating(false)}
        title="New playlist"
        confirmLabel="Create"
        loading={busy}
        onConfirm={create}
      >
        <GlassInput label="Name" value={name} onChangeText={setName} placeholder="Friday night videos" maxLength={80} autoFocus />
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          {(['private', 'friends', 'public'] as const).map((option) => (
            <GlassChip
              key={option}
              label={option[0].toUpperCase() + option.slice(1)}
              selected={visibility === option}
              onPress={() => setVisibility(option)}
            />
          ))}
        </View>
      </GlassModal>
    </Screen>
  );
}
