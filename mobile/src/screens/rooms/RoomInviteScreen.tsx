import React, { useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { UserRow } from '../../components/UserRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { friendApi, roomApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function RoomInviteScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'RoomInvite'>) {
  const { roomId, roomCode } = route.params;
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const friends = useQuery({ queryKey: qk.friends, queryFn: friendApi.list });

  const toggle = (id: string) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const sendInvites = async () => {
    if (!selected.length) return;
    setBusy(true);
    try {
      const result = await roomApi.invite(roomId, selected);
      setSelected([]);
      Alert.alert('Invites sent', `${result.invited} ${result.invited === 1 ? 'friend has' : 'friends have'} been invited.`);
    } catch (err) {
      Alert.alert('Could not invite', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="Invite people" onBack={() => navigation.goBack()} />} scroll>
      <GlassCard glow style={{ marginBottom: 16 }}>
        <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1 }}>ROOM CODE</Text>
        <Text
          selectable
          style={{ color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: 6, marginTop: 8 }}
        >
          {roomCode ?? '—'}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
          Anyone with this code can join while the room stays open.
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <GlassButton
            label={copied ? 'Copied' : 'Copy code'}
            size="sm"
            variant="secondary"
            disabled={!roomCode}
            onPress={async () => {
              if (!roomCode) return;
              await Clipboard.setStringAsync(roomCode);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
          />
          <GlassButton
            label="Share"
            size="sm"
            disabled={!roomCode}
            onPress={async () => {
              if (!roomCode) return;
              try {
                await Share.share({
                  message: `Join my SyncWave room with code ${roomCode}. Open SyncWave → Join room.`,
                });
              } catch {
                /* the user dismissed the share sheet */
              }
            }}
          />
        </View>
      </GlassCard>

      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
        INVITE FRIENDS
      </Text>

      {friends.isLoading ? (
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>Loading friends…</Text>
      ) : friends.data?.items.length ? (
        <>
          <GlassCard padding={8} style={{ marginBottom: 14 }}>
            {friends.data.items.map((friend) => {
              const picked = selected.includes(friend.id);
              return (
                <UserRow
                  key={friend.id}
                  user={friend}
                  onPress={() => toggle(friend.id)}
                  right={
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        borderWidth: 1.5,
                        borderColor: picked ? colors.accent : colors.border,
                        backgroundColor: picked ? colors.accent : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {picked ? <Text style={{ color: colors.accentText, fontSize: 11, fontWeight: '800' }}>✓</Text> : null}
                    </View>
                  }
                />
              );
            })}
          </GlassCard>
          <GlassButton
            label={selected.length ? `Send ${selected.length} invite${selected.length === 1 ? '' : 's'}` : 'Select friends'}
            fullWidth
            disabled={!selected.length}
            loading={busy}
            onPress={sendInvites}
          />
        </>
      ) : (
        <EmptyState
          icon="◍"
          title="No friends to invite yet"
          body="Share the room code instead, or add friends first."
          actionLabel="Find people"
          onAction={() => navigation.navigate('SearchUsers')}
        />
      )}
    </Screen>
  );
}
