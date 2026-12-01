import React from 'react';
import { Alert, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { UserRow } from '../../components/UserRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { friendApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import { formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function FriendRequestsScreen() {
  const navigation = useNavigation<Nav>();
  const { theme } = useTheme();
  const { colors } = theme;
  const client = useQueryClient();
  const requests = useQuery({ queryKey: qk.friendRequests, queryFn: friendApi.requests });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: qk.friendRequests });
    void client.invalidateQueries({ queryKey: qk.friends });
    void client.invalidateQueries({ queryKey: qk.conversations() });
  };

  const respond = async (id: string, action: 'accept' | 'reject') => {
    try {
      await friendApi.respond(id, action);
      refresh();
    } catch (err) {
      Alert.alert('Could not respond', (err as Error).message);
    }
  };

  const cancel = async (id: string) => {
    try {
      await friendApi.cancel(id);
      refresh();
    } catch (err) {
      Alert.alert('Could not cancel', (err as Error).message);
    }
  };

  const incoming = requests.data?.incoming ?? [];
  const outgoing = requests.data?.outgoing ?? [];

  return (
    <Screen header={<GlassHeader title="Friend requests" onBack={() => navigation.goBack()} />} scroll>
      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
        INCOMING
      </Text>
      {requests.isLoading ? <SkeletonList count={3} height={62} /> : null}

      {!requests.isLoading && !incoming.length ? (
        <EmptyState compact icon="◌" title="No incoming requests" body="When someone adds you, it appears here." />
      ) : (
        <GlassCard padding={10} style={{ marginBottom: 20 }}>
          {incoming.map((request) => (
            <View key={request.id} style={{ marginBottom: 4 }}>
              <UserRow
                user={request.user}
                subtitle={request.message || `@${request.user.username} · ${formatRelative(request.createdAt)}`}
                onPress={() => navigation.navigate('UserProfile', { userId: request.user.id })}
              />
              <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 56, paddingBottom: 10 }}>
                <GlassButton label="Accept" size="sm" onPress={() => respond(request.id, 'accept')} />
                <GlassButton label="Decline" size="sm" variant="secondary" onPress={() => respond(request.id, 'reject')} />
              </View>
            </View>
          ))}
        </GlassCard>
      )}

      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 }}>
        SENT
      </Text>
      {outgoing.length ? (
        <GlassCard padding={10}>
          {outgoing.map((request) => (
            <UserRow
              key={request.id}
              user={request.user}
              subtitle={request.status === 'pending' ? 'Waiting for a response' : request.status}
              right={
                request.status === 'pending' ? (
                  <GlassButton label="Cancel" size="sm" variant="ghost" onPress={() => cancel(request.id)} />
                ) : null
              }
              onPress={() => navigation.navigate('UserProfile', { userId: request.user.id })}
            />
          ))}
        </GlassCard>
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>You have not sent any requests.</Text>
      )}
    </Screen>
  );
}
