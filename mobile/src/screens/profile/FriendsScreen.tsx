import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { UserRow } from '../../components/UserRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { chatApi, friendApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function FriendsScreen() {
  const navigation = useNavigation<Nav>();
  const { theme } = useTheme();
  const { colors } = theme;
  const client = useQueryClient();
  const friends = useQuery({ queryKey: qk.friends, queryFn: friendApi.list });

  const messageFriend = async (userId: string, title?: string) => {
    try {
      const conversation = await chatApi.createPrivate(userId);
      void client.invalidateQueries({ queryKey: qk.conversations() });
      navigation.navigate('Chat', { conversationId: conversation.id, title });
    } catch (err) {
      Alert.alert('Could not open chat', (err as Error).message);
    }
  };

  const remove = (id: string, name: string) => {
    Alert.alert('Remove friend?', `${name} will be removed from your friends list.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await friendApi.remove(id);
            void client.invalidateQueries({ queryKey: qk.friends });
          } catch (err) {
            Alert.alert('Could not remove', (err as Error).message);
          }
        },
      },
    ]);
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Friends"
          onBack={() => navigation.goBack()}
          right={
            <Pressable onPress={() => navigation.navigate('SearchUsers')} hitSlop={8}>
              <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>Add</Text>
            </Pressable>
          }
        />
      }
      scroll
    >
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <Pressable onPress={() => navigation.navigate('FriendRequests')} style={{ flex: 1 }}>
          <GlassCard padding={12}>
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>Friend requests</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>Review incoming and sent</Text>
          </GlassCard>
        </Pressable>
        <Pressable onPress={() => navigation.navigate('BlockedUsers')} style={{ flex: 1 }}>
          <GlassCard padding={12}>
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>Blocked</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>Manage blocked accounts</Text>
          </GlassCard>
        </Pressable>
      </View>

      {friends.isLoading ? (
        <SkeletonList count={6} height={62} />
      ) : friends.data?.items.length ? (
        <GlassCard padding={10}>
          {friends.data.items.map((friend) => (
            <UserRow
              key={friend.id}
              user={friend}
              onPress={() => navigation.navigate('UserProfile', { userId: friend.id })}
              right={
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable
                    onPress={() => messageFriend(friend.id, friend.displayName)}
                    hitSlop={6}
                    accessibilityLabel={`Message ${friend.displayName}`}
                  >
                    <Text style={{ color: colors.accent, fontSize: 14 }}>✉</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => remove(friend.id, friend.displayName)}
                    hitSlop={6}
                    accessibilityLabel={`Remove ${friend.displayName}`}
                  >
                    <Text style={{ color: colors.danger, fontSize: 12 }}>✕</Text>
                  </Pressable>
                </View>
              }
            />
          ))}
        </GlassCard>
      ) : (
        <EmptyState
          icon="◍"
          title="No friends yet"
          body="Search by username, send a request, and start watching together."
          actionLabel="Find people"
          onAction={() => navigation.navigate('SearchUsers')}
        />
      )}
    </Screen>
  );
}
