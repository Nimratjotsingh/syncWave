import React from 'react';
import { Alert, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { UserRow } from '../../components/UserRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { userApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

export function BlockedUsersScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'BlockedUsers'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const client = useQueryClient();
  const blocked = useQuery({ queryKey: qk.blocked, queryFn: userApi.blocked });

  const unblock = async (id: string) => {
    try {
      await userApi.unblock(id);
      await blocked.refetch();
      void client.invalidateQueries({ queryKey: qk.friends });
    } catch (err) {
      Alert.alert('Could not unblock', (err as Error).message);
    }
  };

  return (
    <Screen header={<GlassHeader title="Blocked accounts" onBack={() => navigation.goBack()} />} scroll>
      <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 14 }}>
        Blocked people cannot message you, invite you to rooms or see your online status.
      </Text>

      {blocked.isLoading ? (
        <SkeletonList count={3} height={62} />
      ) : blocked.data?.items.length ? (
        <GlassCard padding={10}>
          {blocked.data.items.map((user) => (
            <UserRow
              key={user.id}
              user={user}
              subtitle={`@${user.username}`}
              right={<GlassButton label="Unblock" size="sm" variant="secondary" onPress={() => unblock(user.id)} />}
            />
          ))}
        </GlassCard>
      ) : (
        <EmptyState icon="⌘" title="No blocked accounts" body="People you block will be listed here so you can undo it." />
      )}
    </Screen>
  );
}
