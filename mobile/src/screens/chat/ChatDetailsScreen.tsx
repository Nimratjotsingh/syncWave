import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassModal } from '../../components/glass/GlassModal';
import { UserRow } from '../../components/UserRow';
import { chatApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import type { User } from '../../types';

export function ChatDetailsScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'ChatDetails'>) {
  const { conversationId } = route.params;
  const { theme } = useTheme();
  const { colors } = theme;
  const me = useAuthStore((s) => s.user);
  const client = useQueryClient();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const details = useQuery({
    queryKey: qk.conversation(conversationId),
    queryFn: () => chatApi.conversation(conversationId),
  });

  const conversation = details.data;
  const isGroup = conversation?.type === 'group';
  const isAdmin = Boolean(conversation?.admins?.includes(me?.id ?? ''));
  const participants = (conversation?.participants ?? []).filter(
    (participant): participant is User => typeof participant !== 'string',
  );

  const flag = async (key: 'mute' | 'archive' | 'pin') => {
    try {
      await chatApi.flag(conversationId, key);
      await details.refetch();
      void client.invalidateQueries({ queryKey: qk.conversations() });
    } catch (err) {
      Alert.alert('Could not update', (err as Error).message);
    }
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Chat details"
          onBack={() => navigation.goBack()}
          right={
            isGroup && isAdmin ? (
              <Pressable
                onPress={() => {
                  setName(conversation?.groupName ?? conversation?.title ?? '');
                  setRenaming(true);
                }}
                hitSlop={8}
              >
                <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>Rename</Text>
              </Pressable>
            ) : null
          }
        />
      }
      scroll
    >
      {conversation ? (
        <GlassCard style={{ marginBottom: 16 }}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>
            {conversation.groupName || conversation.title || 'Conversation'}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
            {isGroup ? `Group · ${participants.length} members` : 'Direct message'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <GlassButton
              label={conversation.muted ? 'Unmute' : 'Mute'}
              size="sm"
              variant="secondary"
              onPress={() => flag('mute')}
            />
            <GlassButton
              label={conversation.pinned ? 'Unpin' : 'Pin'}
              size="sm"
              variant="secondary"
              onPress={() => flag('pin')}
            />
            <GlassButton
              label={conversation.archived ? 'Unarchive' : 'Archive'}
              size="sm"
              variant="secondary"
              onPress={() => flag('archive')}
            />
          </View>
        </GlassCard>
      ) : null}

      <Text style={styles.section(colors.textMuted)}>PARTICIPANTS</Text>
      <GlassCard padding={10} style={{ marginBottom: 16 }}>
        {participants.length ? (
          participants.map((participant) => (
            <UserRow
              key={participant.id}
              user={participant}
              onPress={() => navigation.navigate('UserProfile', { userId: participant.id })}
              right={
                conversation?.admins?.includes(participant.id) ? (
                  <Text style={{ color: colors.accent, fontSize: 10, fontWeight: '700' }}>ADMIN</Text>
                ) : null
              }
            />
          ))
        ) : (
          <Text style={{ color: colors.textMuted, fontSize: 13, padding: 6 }}>Participant details are unavailable.</Text>
        )}
      </GlassCard>

      <GlassCard>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Leave this conversation</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 4 }}>
          {isGroup
            ? 'Leaving a group removes it from your list. Your messages stay for other members.'
            : 'Deleting a direct chat removes it from your list on all devices.'}
        </Text>
        <View style={{ marginTop: 12 }}>
          <GlassButton
            label={isGroup ? 'Leave group' : 'Delete conversation'}
            variant="danger"
            size="sm"
            onPress={() => setConfirmDelete(true)}
          />
        </View>
      </GlassCard>

      <GlassModal
        visible={renaming}
        onClose={() => setRenaming(false)}
        title="Rename group"
        description="Everyone in the group will see the new name."
        confirmLabel="Save"
        loading={busy}
        onConfirm={async () => {
          if (name.trim().length < 2) return;
          setBusy(true);
          try {
            await chatApi.updateGroup(conversationId, { name: name.trim() });
            await details.refetch();
            setRenaming(false);
          } catch (err) {
            Alert.alert('Could not rename', (err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <GlassInput label="Group name" value={name} onChangeText={setName} placeholder="Group name" />
      </GlassModal>

      <GlassModal
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={isGroup ? 'Leave group?' : 'Delete conversation?'}
        description="This cannot be undone from your side."
        confirmLabel={isGroup ? 'Leave' : 'Delete'}
        destructive
        onConfirm={async () => {
          setConfirmDelete(false);
          try {
            await chatApi.deleteConversation(conversationId);
            void client.invalidateQueries({ queryKey: qk.conversations() });
            navigation.popToTop();
          } catch (err) {
            Alert.alert('Could not complete', (err as Error).message);
          }
        }}
      />
    </Screen>
  );
}

const styles = {
  section: (color: string) =>
    ({
      color,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1,
      marginBottom: 8,
    }) as const,
};
