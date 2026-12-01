import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassChip } from '../../components/glass/GlassChip';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { RoomCard } from '../../components/RoomCard';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { roomApi, type DiscoverParams } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import type { RoomCategory } from '../../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const CATEGORIES: (RoomCategory | 'all')[] = ['all', 'movies', 'tv', 'music', 'education', 'gaming', 'sports', 'other'];

export function WatchScreen() {
  const navigation = useNavigation<Nav>();
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const [category, setCategory] = useState<RoomCategory | 'all'>('all');
  const [mediaType, setMediaType] = useState<'video' | 'audio' | undefined>();
  const [sort, setSort] = useState<'trending' | 'recent'>('trending');
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');

  const params: DiscoverParams = { q: applied || undefined, category, mediaType, sort, limit: 24 };
  const discover = useQuery({
    queryKey: qk.roomsDiscover(params as unknown as Record<string, unknown>),
    queryFn: () => roomApi.discover(params),
  });

  return (
    <Screen
      header={
        <GlassHeader
          title="Watch together"
          subtitle="Public rooms you can join right now"
          right={
            <Pressable onPress={() => navigation.navigate('CreateRoom')} accessibilityLabel="Create room" hitSlop={8}>
              <Text style={{ fontSize: 20, color: colors.accent }}>＋</Text>
            </Pressable>
          }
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
          height: 42,
          marginBottom: 10,
        }}
      >
        <Text style={{ color: colors.textMuted }}>⌕</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => setApplied(query.trim())}
          placeholder="Search rooms"
          placeholderTextColor={colors.textMuted}
          style={{ flex: 1, color: colors.text, fontSize: 14 }}
          returnKeyType="search"
        />
        {query ? (
          <Pressable
            onPress={() => {
              setQuery('');
              setApplied('');
            }}
            hitSlop={8}
          >
            <Text style={{ color: colors.textMuted, fontSize: 16 }}>×</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 10 }}>
        {CATEGORIES.map((item) => (
          <GlassChip
            key={item}
            label={item === 'all' ? 'All' : item[0].toUpperCase() + item.slice(1)}
            selected={category === item}
            onPress={() => setCategory(item)}
          />
        ))}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
        <GlassChip label="Any media" selected={!mediaType} onPress={() => setMediaType(undefined)} size="sm" />
        <GlassChip label="Video" selected={mediaType === 'video'} onPress={() => setMediaType('video')} size="sm" />
        <GlassChip label="Audio" selected={mediaType === 'audio'} onPress={() => setMediaType('audio')} size="sm" />
        <View style={{ flex: 1 }} />
        <GlassChip
          label={sort === 'trending' ? 'Trending' : 'Recent'}
          onPress={() => setSort(sort === 'trending' ? 'recent' : 'trending')}
          size="sm"
        />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        {discover.isLoading ? (
          <SkeletonList count={4} height={150} />
        ) : discover.data?.items.length ? (
          discover.data.items.map((room) => (
            <RoomCard key={room.id} room={room} onPress={() => navigation.navigate('WatchParty', { roomId: room.id })} />
          ))
        ) : (
          <EmptyState
            icon="▷"
            title="No rooms match"
            body="Try another category, or start a room and invite friends with the code."
            actionLabel="Create a room"
            onAction={() => navigation.navigate('CreateRoom')}
          />
        )}

        <GlassCard style={{ marginTop: 10 }}>
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Want a music-only session?</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4, lineHeight: 17 }}>
            Choose audio when creating a room for a smaller player with the queue always visible.
          </Text>
          <View style={{ marginTop: 12 }}>
            <GlassButton
              label="Start listening room"
              size="sm"
              onPress={() => navigation.navigate('CreateRoom')}
            />
          </View>
        </GlassCard>
      </ScrollView>
    </Screen>
  );
}
