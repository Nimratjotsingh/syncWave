import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Headphones, Plus, Search, Sparkles, X } from 'lucide-react-native';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassChip } from '../../components/glass/GlassChip';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassSurface } from '../../components/glass/GlassSurface';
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
const MEDIA_FILTERS: { key: 'video' | 'audio' | undefined; label: string }[] = [
  { key: undefined, label: 'Any media' },
  { key: 'video', label: 'Video' },
  { key: 'audio', label: 'Audio' },
];

function Segment({
  options,
  value,
  onChange,
}: {
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
}) {
  const { theme } = useTheme();
  const { colors, radii } = theme;
  return (
    <View
      style={{
        flexDirection: 'row',
        padding: 3,
        borderRadius: radii.pill,
        backgroundColor: colors.glassSubtle,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      }}
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 5,
              borderRadius: radii.pill,
              backgroundColor: active ? colors.text : 'transparent',
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '600',
                color: active ? colors.textInverse : colors.textMuted,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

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

  const total = discover.data?.items.length ?? 0;

  return (
    <Screen
      header={
        <GlassHeader
          large
          title="Watch together"
          subtitle={
            discover.data
              ? `${total} public ${total === 1 ? 'room' : 'rooms'} open now`
              : 'Public rooms you can join right now'
          }
          right={
            <Pressable
              onPress={() => navigation.navigate('CreateRoom')}
              accessibilityLabel="Create room"
              hitSlop={8}
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.text,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Plus size={19} color={colors.textInverse} />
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
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          paddingHorizontal: 12,
          height: 44,
          marginTop: 4,
          marginBottom: 12,
        }}
      >
        <Search size={16} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => setApplied(query.trim())}
          placeholder="Search rooms, hosts or titles"
          placeholderTextColor={colors.textMuted}
          style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 0 }}
          returnKeyType="search"
        />
        {query ? (
          <Pressable
            onPress={() => {
              setQuery('');
              setApplied('');
            }}
            hitSlop={8}
            accessibilityLabel="Clear search"
          >
            <X size={15} color={colors.textMuted} />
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

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 }}>
        {MEDIA_FILTERS.map((filter) => (
          <GlassChip
            key={filter.label}
            label={filter.label}
            selected={mediaType === filter.key}
            onPress={() => setMediaType(filter.key)}
            size="sm"
          />
        ))}
        <View style={{ flex: 1 }} />
        <Segment
          options={[
            { key: 'trending', label: 'Trending' },
            { key: 'recent', label: 'Newest' },
          ]}
          value={sort}
          onChange={(key) => setSort(key as 'trending' | 'recent')}
        />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700', letterSpacing: 0.2 }}>
            {applied ? `Results for “${applied}”` : category === 'all' ? 'Live rooms' : `${category[0].toUpperCase()}${category.slice(1)} rooms`}
          </Text>
          {discover.data ? (
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{total}</Text>
          ) : null}
        </View>

        {discover.isLoading ? (
          <SkeletonList count={4} height={150} />
        ) : discover.data?.items.length ? (
          discover.data.items.map((room) => (
            <RoomCard key={room.id} room={room} onPress={() => navigation.navigate('WatchParty', { roomId: room.id })} />
          ))
        ) : (
          <EmptyState
            icon={<Sparkles size={20} color={colors.textMuted} />}
            title="No rooms match"
            body="Try another category, or start a room and invite friends with the code."
            actionLabel="Create a room"
            onAction={() => navigation.navigate('CreateRoom')}
          />
        )}

        <GlassSurface variant="subtle" radius={radii.lg} style={{ marginTop: 14, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', gap: 14, padding: 16, alignItems: 'center' }}>
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.accentSoft,
              }}
            >
              <Headphones size={19} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Music-only session?</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 3, lineHeight: 17 }}>
                Choose audio when you create a room. The player shrinks and the queue stays in view.
              </Text>
            </View>
          </View>
          <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            <GlassButton
              label="Start a listening room"
              size="sm"
              fullWidth
              onPress={() => navigation.navigate('CreateRoom')}
            />
          </View>
        </GlassSurface>
      </ScrollView>
    </Screen>
  );
}
