import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassChip } from '../../components/glass/GlassChip';
import { GlassBottomSheet } from '../../components/glass/GlassBottomSheet';
import { GlassModal } from '../../components/glass/GlassModal';
import { SettingRow } from '../../components/SettingRow';
import { UserRow } from '../../components/UserRow';
import { roomApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { useRoomStore } from '../../store/roomStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import type { RoomCategory, RoomMember, RoomPrivacy } from '../../types';

const CATEGORIES: RoomCategory[] = ['movies', 'tv', 'music', 'education', 'gaming', 'sports', 'other'];
const PRIVACY: { value: RoomPrivacy; label: string }[] = [
  { value: 'public', label: 'Public' },
  { value: 'friends', label: 'Friends' },
  { value: 'invite', label: 'Invite only' },
  { value: 'private', label: 'Private' },
];
const ADD_PERMISSIONS = ['everyone', 'friends', 'moderators', 'host'] as const;

export function RoomSettingsScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'RoomSettings'>) {
  const { roomId } = route.params;
  const { theme } = useTheme();
  const { colors } = theme;
  const user = useAuthStore((s) => s.user);
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<RoomMember | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const roomQuery = useQuery({ queryKey: qk.room(roomId), queryFn: () => roomApi.get(roomId) });
  const room = roomQuery.data;

  useEffect(() => {
    if (!room) return;
    setName(room.name);
    setDescription(room.description ?? '');
  }, [room?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const isHost = Boolean(room && user && room.ownerId === user.id);
  const canModerate = isHost || room?.viewerRole === 'moderator';

  const refresh = async () => {
    const updated = await roomApi.get(roomId);
    useRoomStore.getState().setRoom({ ...updated, queue: useRoomStore.getState().queue });
    client.setQueryData(qk.room(roomId), updated);
    void client.invalidateQueries({ queryKey: qk.roomsMine });
  };

  const patch = async (body: Record<string, unknown>) => {
    try {
      await roomApi.update(roomId, body);
      await refresh();
    } catch (err) {
      Alert.alert('Could not update room', (err as Error).message);
    }
  };

  const saveBasics = async () => {
    setSaving(true);
    try {
      await roomApi.update(roomId, {
        name: name.trim(),
        description: description.trim(),
        category: room?.category,
        privacy: room?.privacy,
      });
      await refresh();
      Alert.alert('Saved', 'Room details updated for everyone.');
    } catch (err) {
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const permissions = room?.roomPermissions;

  return (
    <Screen header={<GlassHeader title="Room settings" onBack={() => navigation.goBack()} />} scroll>
      {!room ? (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>Loading room…</Text>
      ) : (
        <>
          <GlassCard style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginBottom: 10 }}>Details</Text>
            <View style={{ gap: 12 }}>
              <GlassInput label="Name" value={name} onChangeText={setName} editable={isHost} maxLength={80} />
              <GlassInput
                label="Description"
                value={description}
                onChangeText={setDescription}
                editable={isHost}
                multiline
                maxLength={500}
              />
            </View>
            {isHost ? (
              <View style={{ marginTop: 12 }}>
                <GlassButton label="Save details" size="sm" loading={saving} onPress={saveBasics} />
              </View>
            ) : null}
          </GlassCard>

          <GlassCard style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Visibility</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {PRIVACY.map((option) => (
                <GlassChip
                  key={option.value}
                  label={option.label}
                  selected={room.privacy === option.value}
                  onPress={() => (isHost ? patch({ privacy: option.value }) : undefined)}
                />
              ))}
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>
              Room code: {room.roomCode ?? 'not available'}
            </Text>
          </GlassCard>

          {isHost ? (
            <GlassCard style={{ marginBottom: 14 }}>
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginBottom: 6 }}>Playback & queue</Text>
              <SettingRow
                label="Everyone can control playback"
                value={permissions?.everyoneControls ?? false}
                onValueChange={(value) => patch({ roomPermissions: { ...permissions, everyoneControls: value } })}
              />
              <SettingRow
                label="Everyone can vote"
                value={permissions?.everyoneCanVote ?? true}
                onValueChange={(value) => patch({ roomPermissions: { ...permissions, everyoneCanVote: value } })}
              />
              <SettingRow
                label="Only the host manages the queue"
                value={permissions?.hostOnlyQueueManagement ?? false}
                onValueChange={(value) => patch({ roomPermissions: { ...permissions, hostOnlyQueueManagement: value } })}
              />
              <View style={{ marginTop: 8 }}>
                <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.4, marginBottom: 6 }}>
                  WHO CAN ADD MEDIA
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {ADD_PERMISSIONS.map((option) => (
                    <GlassChip
                      key={option}
                      label={option[0].toUpperCase() + option.slice(1)}
                      selected={(permissions?.addPermission ?? 'everyone') === option}
                      onPress={() => patch({ roomPermissions: { ...permissions, addPermission: option } })}
                    />
                  ))}
                </View>
              </View>
              <View style={{ marginTop: 6 }}>
                <SettingRow
                  label="Lock the room"
                  description="New participants cannot join while locked."
                  value={room.isLocked}
                  onValueChange={(value) => patch({ isLocked: value })}
                />
              </View>
            </GlassCard>
          ) : (
            <GlassCard style={{ marginBottom: 14 }}>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                Only the host can change room settings. Playback controls follow the host's permissions.
              </Text>
            </GlassCard>
          )}

          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
            PARTICIPANTS · {room.members.length}
          </Text>
          <GlassCard padding={8} style={{ marginBottom: 16 }}>
            {room.members.map((member) => (
              <UserRow
                key={member.userId}
                user={{
                  id: member.userId,
                  username: member.username ?? '',
                  displayName: member.displayName ?? member.username ?? 'Member',
                  avatar: member.avatar ?? undefined,
                }}
                subtitle={`${member.role}${member.muted ? ' · muted' : ''}`}
                onPress={() => setSelected(member)}
                right={
                  canModerate ? (
                    <Pressable onPress={() => setSelected(member)} hitSlop={8} accessibilityLabel="Member actions">
                      <Text style={{ color: colors.textMuted, fontSize: 16 }}>•••</Text>
                    </Pressable>
                  ) : null
                }
              />
            ))}
          </GlassCard>

          <GlassCard>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <GlassButton
                label="Invite"
                size="sm"
                variant="secondary"
                onPress={() => navigation.navigate('RoomInvite', { roomId, roomCode: room.roomCode })}
              />
              <GlassButton label="Report" size="sm" variant="secondary" onPress={() => navigation.navigate('RoomReport', { roomId })} />
              <GlassButton label="Browser history" size="sm" variant="secondary" onPress={() => navigation.navigate('BrowserHistory')} />
            </View>
            <View style={{ marginTop: 12, gap: 8 }}>
              {!isHost ? (
                <GlassButton label="Leave room" variant="danger" size="sm" onPress={() => setConfirmLeave(true)} />
              ) : (
                <GlassButton label="End room for everyone" variant="danger" size="sm" onPress={() => setConfirmEnd(true)} />
              )}
            </View>
          </GlassCard>
        </>
      )}

      <GlassBottomSheet visible={selected !== null} onClose={() => setSelected(null)} title={selected?.displayName ?? 'Member'} heightRatio={0.5}>
        <View style={{ paddingHorizontal: 20, gap: 8 }}>
          <GlassButton
            label={selected?.role === 'moderator' ? 'Remove moderator' : 'Make moderator'}
            variant="secondary"
            fullWidth
            onPress={async () => {
              if (!selected) return;
              const makeModerator = selected.role !== 'moderator';
              setSelected(null);
              await patch({});
              try {
                await roomApi.moderator(roomId, selected.userId, makeModerator);
                await refresh();
              } catch (err) {
                Alert.alert('Could not update role', (err as Error).message);
              }
            }}
          />
          {isHost && selected?.role !== 'owner' ? (
            <GlassButton
              label="Transfer host"
              variant="secondary"
              fullWidth
              onPress={() => {
                const member = selected;
                setSelected(null);
                Alert.alert('Transfer host?', `${member?.displayName ?? 'This member'} will control the room.`, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Transfer',
                    onPress: async () => {
                      if (!member) return;
                      try {
                        await roomApi.transfer(roomId, member.userId);
                        await refresh();
                      } catch (err) {
                        Alert.alert('Could not transfer', (err as Error).message);
                      }
                    },
                  },
                ]);
              }}
            />
          ) : null}
          {canModerate && selected?.role !== 'owner' ? (
            <GlassButton
              label="Remove from room"
              variant="danger"
              fullWidth
              onPress={() => {
                const member = selected;
                setSelected(null);
                Alert.alert('Remove member?', 'They can rejoin unless you ban them.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: async () => {
                      if (!member) return;
                      try {
                        await roomApi.kick(roomId, member.userId, false);
                        await refresh();
                      } catch (err) {
                        Alert.alert('Could not remove', (err as Error).message);
                      }
                    },
                  },
                  {
                    text: 'Remove & ban',
                    style: 'destructive',
                    onPress: async () => {
                      if (!member) return;
                      try {
                        await roomApi.kick(roomId, member.userId, true);
                        await refresh();
                      } catch (err) {
                        Alert.alert('Could not ban', (err as Error).message);
                      }
                    },
                  },
                ]);
              }}
            />
          ) : null}
        </View>
      </GlassBottomSheet>

      <GlassModal
        visible={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        title="End this room?"
        description="Playback stops for everyone and the room closes. No one can rejoin a closed room."
        confirmLabel="End room"
        destructive
        onConfirm={async () => {
          setConfirmEnd(false);
          try {
            await roomApi.end(roomId);
            useRoomStore.getState().leaveRoom();
            navigation.navigate('Main');
          } catch (err) {
            Alert.alert('Could not end room', (err as Error).message);
          }
        }}
      />

      <GlassModal
        visible={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title="Leave this room?"
        description="You can rejoin with the room code while it is live."
        confirmLabel="Leave"
        destructive
        onConfirm={async () => {
          setConfirmLeave(false);
          try {
            await roomApi.leave(roomId);
            useRoomStore.getState().leaveRoom();
            navigation.navigate('Main');
          } catch (err) {
            Alert.alert('Could not leave', (err as Error).message);
          }
        }}
      />
    </Screen>
  );
}
