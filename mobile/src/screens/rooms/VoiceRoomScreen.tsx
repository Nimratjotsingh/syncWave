import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { Avatar } from '../../components/glass/Avatar';
import { EmptyState } from '../../components/glass/EmptyState';
import { roomApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { VoiceClient, type VoiceMember } from '../../features/voice/VoiceClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

/**
 * Voice rooms relay signaling only; audio needs `react-native-webrtc`, a native
 * module that requires a development build (`expo prebuild`). Rather than
 * pretending, the screen joins the real voice channel — so presence, mute state
 * and membership are accurate — and names the missing piece when audio cannot
 * start.
 */
export function VoiceRoomScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'VoiceRoom'>) {
  const { roomId } = route.params;
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const user = useAuthStore((s) => s.user);

  const [members, setMembers] = useState<VoiceMember[]>([]);
  const [muted, setMuted] = useState(true);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clientRef = useRef<VoiceClient | null>(null);

  const roomQuery = useQuery({ queryKey: qk.room(roomId), queryFn: () => roomApi.get(roomId) });
  const room = roomQuery.data;

  const client = useMemo(() => {
    if (!user) return null;
    const instance = new VoiceClient(user.id);
    clientRef.current = instance;
    return instance;
  }, [user]);

  useEffect(() => {
    if (!client) return;
    const unsubscribe = client.subscribe((state) => {
      setMembers(state.members);
      setMuted(state.muted);
    });
    return () => {
      unsubscribe();
      void client.leave();
    };
  }, [client]);

  const join = async () => {
    if (!client) return;
    setBusy(true);
    setError(null);
    try {
      const list = await client.join(roomId);
      setMembers(list);
      setJoined(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleMute = async () => {
    if (!client) return;
    if (!client.hasMedia) {
      Alert.alert(
        'Microphone needs a dev build',
        'Audio tracks require the react-native-webrtc native module, which cannot run in Expo Go. Install it and rebuild the app to unmute. Your mute state still syncs to the room.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sync state anyway', onPress: () => void client.setMuted(!muted) },
        ],
      );
      return;
    }
    await client.setMuted(!muted);
  };

  return (
    <Screen header={<GlassHeader title="Voice room" subtitle={room?.name} onBack={() => navigation.goBack()} />} scroll>
      <GlassCard glow style={{ alignItems: 'center', marginBottom: 16 }}>
        <View
          style={{
            width: 92,
            height: 92,
            borderRadius: 46,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: joined ? colors.accentSoft : colors.glassSubtle,
            borderWidth: 1,
            borderColor: joined ? colors.accent : colors.border,
            marginBottom: 12,
          }}
        >
          <Text style={{ fontSize: 34, color: joined ? colors.accent : colors.textMuted }}>◉</Text>
        </View>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>
          {joined ? (muted ? 'Connected · muted' : 'Connected · live') : 'Not connected'}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4, textAlign: 'center', maxWidth: 280 }}>
          {joined
            ? 'You are in the voice channel. Microphones start muted so nobody is heard by accident.'
            : 'Join the voice channel to see who is talking. Audio is peer-to-peer; the server only relays signaling.'}
        </Text>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          {!joined ? (
            <GlassButton label="Join voice" onPress={join} loading={busy} />
          ) : (
            <>
              <GlassButton
                label={muted ? 'Unmute' : 'Mute'}
                variant={muted ? 'primary' : 'secondary'}
                onPress={toggleMute}
              />
              <GlassButton
                label="Leave"
                variant="secondary"
                onPress={async () => {
                  await client?.leave();
                  setJoined(false);
                  setMembers([]);
                }}
              />
            </>
          )}
        </View>
        {error ? <Text style={{ color: colors.danger, fontSize: 12, marginTop: 12 }}>{error}</Text> : null}
      </GlassCard>

      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
        IN VOICE · {members.length}
      </Text>
      {members.length ? (
        <GlassCard padding={10} style={{ marginBottom: 16 }}>
          {members.map((member) => (
            <View key={member.socketId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Avatar uri={member.avatar} name={member.displayName ?? member.username} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
                  {member.displayName ?? member.username}
                  {member.userId === user?.id ? ' (you)' : ''}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                  {member.muted ? 'Muted' : 'Speaking'}
                </Text>
              </View>
              <Text style={{ color: member.muted ? colors.textMuted : colors.success, fontSize: 14 }}>
                {member.muted ? '◌' : '◉'}
              </Text>
            </View>
          ))}
        </GlassCard>
      ) : (
        <EmptyState
          compact
          icon="◉"
          title="Nobody in voice yet"
          body="Join and invite the room. Everyone starts muted."
        />
      )}

      <GlassCard>
        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>About voice audio</Text>
        <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 17, marginTop: 6 }}>
          SyncWave ships without the WebRTC native module so Expo Go keeps working. In a development build, install
          react-native-webrtc and provide a VoiceMediaAdapter to this screen: the signaling, mute and presence plumbing is
          already wired. TURN is optional but recommended for restrictive networks.
        </Text>
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 12 }} />
        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
          Room code: {room?.roomCode ?? '—'} · {room?.participantCount ?? 0} in the room
        </Text>
        <View style={{ marginTop: 12 }}>
          <GlassButton label="Back to the party" size="sm" variant="secondary" onPress={() => navigation.goBack()} />
        </View>
      </GlassCard>
    </Screen>
  );
}
