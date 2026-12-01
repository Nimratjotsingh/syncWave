import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassChip } from '../../components/glass/GlassChip';
import { GlassCard } from '../../components/glass/GlassCard';
import { MediaRow } from '../../components/MediaRow';
import { roomApi } from '../../api/endpoints';
import { useRoomStore } from '../../store/roomStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import type { MediaItem, RoomCategory, RoomPrivacy } from '../../types';

const CATEGORIES: RoomCategory[] = ['movies', 'tv', 'music', 'education', 'gaming', 'sports', 'other'];
const PRIVACY: { value: RoomPrivacy; label: string; hint: string }[] = [
  { value: 'public', label: 'Public', hint: 'Anyone can find and join from discovery.' },
  { value: 'friends', label: 'Friends', hint: 'Only your friends can join.' },
  { value: 'invite', label: 'Invite only', hint: 'People need the room code or an invite.' },
  { value: 'private', label: 'Private', hint: 'Hidden from discovery, code required.' },
];

export function CreateRoomScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CreateRoom'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const presetUrl = route.params?.mediaUrl;
  const presetTitle = route.params?.title;

  const [name, setName] = useState(presetTitle ? `Watching ${presetTitle}`.slice(0, 60) : '');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<RoomCategory>(presetUrl && /music|audio/.test(presetUrl) ? 'music' : 'movies');
  const [privacy, setPrivacy] = useState<RoomPrivacy>('public');
  const [maximum, setMaximum] = useState('25');
  const [mediaUrl, setMediaUrl] = useState(presetUrl ?? '');
  const [media, setMedia] = useState<MediaItem | null>(null);
  const [resolving, setResolving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!presetUrl) return;
    void resolve(presetUrl);
    // Resolve the URL the screen was opened with exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolve = async (url: string) => {
    if (!url.trim()) return;
    setResolving(true);
    setError(null);
    try {
      const item = await roomApi.resolve(url.trim());
      setMedia(item);
      if (!name.trim()) setName(`Watching ${item.title}`.slice(0, 60));
    } catch (err) {
      setMedia(null);
      setError(`Could not read that link: ${(err as Error).message}`);
    } finally {
      setResolving(false);
    }
  };

  const create = async () => {
    if (name.trim().length < 2) return setError('Give your room a name.');
    const limit = Number.parseInt(maximum, 10);
    if (!Number.isFinite(limit) || limit < 2 || limit > 500) return setError('Participant limit must be between 2 and 500.');
    setBusy(true);
    setError(null);
    try {
      const room = await roomApi.create({
        name: name.trim(),
        description: description.trim() || undefined,
        category,
        privacy,
        maximumParticipants: limit,
        media: mediaUrl.trim()
          ? {
              url: media?.url ?? mediaUrl.trim(),
              title: media?.title,
              thumbnail: media?.thumbnail,
              mediaType: media?.mediaType,
            }
          : undefined,
      });
      useRoomStore.getState().enterRoom(room);
      const listening = category === 'music' || media?.mediaType === 'audio';
      navigation.replace(listening ? 'ListenTogether' : 'WatchParty', { roomId: room.id });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="Create a room" onBack={() => navigation.goBack()} />} scroll>
      <View style={{ gap: 14 }}>
        <GlassInput label="Room name" value={name} onChangeText={setName} placeholder="Friday movie night" maxLength={80} />
        <GlassInput
          label="Description"
          value={description}
          onChangeText={setDescription}
          placeholder="What are you watching?"
          multiline
          maxLength={500}
        />

        <View>
          <Text style={labelStyle(colors.textSecondary)}>CATEGORY</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {CATEGORIES.map((item) => (
              <GlassChip
                key={item}
                label={item[0].toUpperCase() + item.slice(1)}
                selected={category === item}
                onPress={() => setCategory(item)}
              />
            ))}
          </View>
        </View>

        <View>
          <Text style={labelStyle(colors.textSecondary)}>WHO CAN JOIN</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {PRIVACY.map((option) => (
              <GlassChip
                key={option.value}
                label={option.label}
                selected={privacy === option.value}
                onPress={() => setPrivacy(option.value)}
              />
            ))}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6 }}>
            {PRIVACY.find((option) => option.value === privacy)?.hint}
          </Text>
        </View>

        <GlassInput
          label="Maximum participants"
          value={maximum}
          onChangeText={setMaximum}
          keyboardType="number-pad"
          maxLength={3}
          hint="Between 2 and 500"
        />

        <GlassInput
          label="Start with a link (optional)"
          value={mediaUrl}
          onChangeText={(value) => {
            setMediaUrl(value);
            setMedia(null);
          }}
          onBlur={() => void resolve(mediaUrl)}
          onSubmitEditing={() => void resolve(mediaUrl)}
          placeholder="Paste a YouTube link or video ID"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          rightSlot={
            <GlassButton label={resolving ? '…' : 'Load'} size="sm" variant="ghost" onPress={() => void resolve(mediaUrl)} />
          }
        />

        {media ? (
          <GlassCard padding={10}>
            <MediaRow media={media} subtitle={`${media.provider} · ${media.mediaType}`} />
          </GlassCard>
        ) : (
          <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16 }}>
            You can also pick something after the room opens. No API key is needed: links resolve through the backend and
            play in the official YouTube embed.
          </Text>
        )}

        {error ? <Text style={{ color: colors.danger, fontSize: 13 }}>{error}</Text> : null}

        <GlassButton label="Open room" size="lg" fullWidth loading={busy} onPress={create} />
        <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center' }}>
          You will be the host. A room code is generated so friends can join instantly.
        </Text>
      </View>
    </Screen>
  );
}

const labelStyle = (color: string) =>
  ({ color, fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.4 });
