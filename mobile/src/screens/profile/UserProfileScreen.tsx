import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { Avatar } from '../../components/glass/Avatar';
import { SkeletonCard } from '../../components/glass/Skeleton';
import { chatApi, friendApi, userApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import { formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';

export function UserProfileScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'UserProfile'>) {
  const { userId } = route.params;
  const { theme } = useTheme();
  const { colors } = theme;
  const me = useAuthStore((s) => s.user);
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const isMe = me?.id === userId;

  const profile = useQuery({ queryKey: qk.user(userId), queryFn: () => userApi.get(userId) });

  const message = async () => {
    setBusy(true);
    try {
      const conversation = await chatApi.createPrivate(userId);
      void client.invalidateQueries({ queryKey: qk.conversations() });
      navigation.navigate('Chat', { conversationId: conversation.id, title: profile.data?.displayName });
    } catch (err) {
      Alert.alert('Could not open chat', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendRequest = async () => {
    setBusy(true);
    try {
      await friendApi.send(userId);
      await profile.refetch();
    } catch (err) {
      Alert.alert('Could not send request', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleBlock = async () => {
    const blocked = profile.data?.relation === 'blocked';
    setBusy(true);
    try {
      if (blocked) await userApi.unblock(userId);
      else await userApi.block(userId);
      await profile.refetch();
      void client.invalidateQueries({ queryKey: qk.blocked });
      void client.invalidateQueries({ queryKey: qk.friends });
    } catch (err) {
      Alert.alert('Could not update', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const user = profile.data;

  return (
    <Screen header={<GlassHeader title="Profile" onBack={() => navigation.goBack()} />} scroll>
      {profile.isLoading ? <SkeletonCard lines={4} /> : null}
      {user ? (
        <>
          <GlassCard glow style={{ alignItems: 'center', marginBottom: 16 }}>
            <Avatar uri={user.avatar} name={user.displayName} size={88} ring online={user.isOnline} />
            <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700', marginTop: 12 }}>{user.displayName}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 2 }}>@{user.username}</Text>
            {user.bio ? (
              <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 10, lineHeight: 19 }}>
                {user.bio}
              </Text>
            ) : null}
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 10 }}>
              {user.isOnline
                ? 'Online now'
                : user.lastSeen
                  ? `Last seen ${formatRelative(user.lastSeen)} ago`
                  : 'Offline'}
            </Text>

            {!isMe ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 18, flexWrap: 'wrap', justifyContent: 'center' }}>
                <GlassButton label="Message" size="sm" onPress={message} loading={busy} />
                {user.relation === 'friend' ? (
                  <GlassButton label="Friends" size="sm" variant="secondary" disabled />
                ) : user.relation === 'request_sent' ? (
                  <GlassButton label="Request sent" size="sm" variant="secondary" disabled />
                ) : user.relation === 'request_received' ? (
                  <GlassButton
                    label="Respond to request"
                    size="sm"
                    variant="secondary"
                    onPress={() => navigation.navigate('FriendRequests')}
                  />
                ) : user.relation === 'blocked' ? (
                  <GlassButton label="Unblock" size="sm" variant="secondary" onPress={toggleBlock} loading={busy} />
                ) : (
                  <GlassButton label="Add friend" size="sm" variant="secondary" onPress={sendRequest} loading={busy} />
                )}
                {user.relation !== 'blocked' ? (
                  <GlassButton label="Block" size="sm" variant="ghost" onPress={toggleBlock} loading={busy} />
                ) : null}
              </View>
            ) : (
              <View style={{ marginTop: 14 }}>
                <GlassButton label="Edit profile" size="sm" variant="secondary" onPress={() => navigation.navigate('EditProfile')} />
              </View>
            )}
          </GlassCard>

          <GlassCard>
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', marginBottom: 10 }}>Account</Text>
            <Detail label="Username" value={`@${user.username}`} />
            <Detail label="Joined" value={user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Unknown'} />
            <Detail label="Friends" value={String(user.friendsCount ?? '—')} />
            {isMe ? <Detail label="Email" value={user.email ?? '—'} /> : null}
          </GlassCard>
        </>
      ) : null}
    </Screen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  const { colors } = theme;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 }}>
      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '500' }}>{value}</Text>
    </View>
  );
}
