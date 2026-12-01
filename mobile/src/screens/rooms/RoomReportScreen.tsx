import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassChip } from '../../components/glass/GlassChip';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassButton } from '../../components/glass/GlassButton';
import { Avatar } from '../../components/glass/Avatar';
import { roomApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

const REASONS = [
  { value: 'harassment', label: 'Harassment' },
  { value: 'spam', label: 'Spam' },
  { value: 'inappropriate_content', label: 'Inappropriate content' },
  { value: 'copyright', label: 'Copyright' },
  { value: 'hate_speech', label: 'Hate speech' },
  { value: 'other', label: 'Something else' },
] as const;

type Reason = (typeof REASONS)[number]['value'];

export function RoomReportScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'RoomReport'>) {
  const { roomId, targetUserId } = route.params;
  const { theme } = useTheme();
  const { colors } = theme;
  const me = useAuthStore((s) => s.user);
  const [reason, setReason] = useState<Reason | null>(null);
  const [target, setTarget] = useState<string | null>(targetUserId ?? null);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const roomQuery = useQuery({ queryKey: qk.room(roomId), queryFn: () => roomApi.get(roomId) });
  const members = (roomQuery.data?.members ?? []).filter((member) => member.userId !== me?.id);

  const submit = async () => {
    if (!reason) {
      Alert.alert('Choose a reason', 'Tell us what went wrong so we can review it.');
      return;
    }
    setBusy(true);
    try {
      await roomApi.report(roomId, {
        targetUserId: target ?? undefined,
        reason,
        description: description.trim() || undefined,
      });
      setSent(true);
    } catch (err) {
      Alert.alert('Could not send report', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen header={<GlassHeader title="Report sent" onBack={() => navigation.goBack()} />} scroll>
        <GlassCard glow>
          <Text style={{ color: colors.success, fontSize: 18, fontWeight: '700' }}>Thanks for telling us</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 20, marginTop: 8 }}>
            Your report is queued for moderation. Reports are private: the person you reported is not told who submitted
            it. You can keep using the room.
          </Text>
          <View style={{ marginTop: 16 }}>
            <GlassButton label="Back to room" onPress={() => navigation.goBack()} fullWidth />
          </View>
        </GlassCard>
      </Screen>
    );
  }

  return (
    <Screen header={<GlassHeader title="Report a problem" onBack={() => navigation.goBack()} />} scroll>
      <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 20, marginBottom: 16 }}>
        Reports go to moderators. Include the person involved if the issue is with a participant.
      </Text>

      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
        WHO IS THIS ABOUT?
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        <GlassChip label="The room itself" selected={target === null} onPress={() => setTarget(null)} />
        {members.map((member) => (
          <GlassChip
            key={member.userId}
            label={member.displayName ?? member.username ?? 'Member'}
            selected={target === member.userId}
            onPress={() => setTarget(member.userId)}
          />
        ))}
      </View>

      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
        REASON
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        {REASONS.map((option) => (
          <GlassChip
            key={option.value}
            label={option.label}
            tone={reason === option.value ? 'danger' : 'default'}
            selected={reason === option.value}
            onPress={() => setReason(option.value)}
          />
        ))}
      </View>

      <GlassInput
        label="What happened? (optional)"
        value={description}
        onChangeText={setDescription}
        placeholder="Add details that help moderators"
        multiline
        maxLength={1000}
        hint={`${description.length}/1000`}
      />

      <View style={{ marginTop: 18 }}>
        <GlassButton label="Submit report" variant="danger" fullWidth loading={busy} onPress={submit} />
      </View>
    </Screen>
  );
}
