import React, { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassModal } from '../../components/glass/GlassModal';
import { GlassInput } from '../../components/glass/GlassInput';
import { UserRow } from '../../components/UserRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { friendApi, userApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useTheme } from '../../theme/ThemeProvider';
import type { RootStackParamList } from '../../navigation/types';
import type { User } from '../../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SearchUsersScreen() {
  const navigation = useNavigation<Nav>();
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<User | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 320);
    return () => clearTimeout(timer);
  }, [input]);

  const results = useQuery({
    queryKey: qk.searchUsers(query),
    queryFn: () => userApi.search(query),
    enabled: query.length >= 2,
  });

  const send = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await friendApi.send(target.id, note.trim() || undefined);
      setTarget(null);
      setNote('');
      await results.refetch();
    } catch (err) {
      Alert.alert('Could not send request', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<GlassHeader title="Find people" onBack={() => navigation.goBack()} />} scroll>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.inputBackground,
          borderRadius: radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          height: 46,
          marginBottom: 14,
        }}
      >
        <Text style={{ color: colors.textMuted }}>⌕</Text>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Search by username or name"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          style={{ flex: 1, color: colors.text, fontSize: 15 }}
          returnKeyType="search"
        />
      </View>

      {query.length < 2 ? (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
          Type at least two characters. You can only find people who allow discovery by username.
        </Text>
      ) : results.isLoading ? (
        <SkeletonList count={4} height={62} />
      ) : results.data?.items.length ? (
        <GlassCard padding={10}>
          {results.data.items.map((user) => (
            <UserRow
              key={user.id}
              user={user}
              onPress={() => navigation.navigate('UserProfile', { userId: user.id })}
              right={
                user.relation === 'friend' ? (
                  <Text style={{ color: colors.success, fontSize: 11, fontWeight: '700' }}>FRIEND</Text>
                ) : user.relation === 'request_sent' ? (
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>Sent</Text>
                ) : user.relation === 'request_received' ? (
                  <GlassButton label="Review" size="sm" onPress={() => navigation.navigate('FriendRequests')} />
                ) : (
                  <GlassButton label="Add" size="sm" onPress={() => setTarget(user)} />
                )
              }
            />
          ))}
        </GlassCard>
      ) : (
        <EmptyState icon="⌕" title="No one found" body="Check the spelling, or search a different username." />
      )}

      <GlassModal
        visible={target !== null}
        onClose={() => setTarget(null)}
        title={`Add ${target?.displayName ?? 'friend'}?`}
        description="They will get a request. You can add a short note."
        confirmLabel="Send request"
        loading={busy}
        onConfirm={send}
      >
        <GlassInput
          label="Note (optional)"
          value={note}
          onChangeText={setNote}
          placeholder="Say hi"
          maxLength={140}
        />
      </GlassModal>
    </Screen>
  );
}
