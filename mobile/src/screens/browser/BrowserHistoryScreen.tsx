import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassChip } from '../../components/glass/GlassChip';
import { MediaRow } from '../../components/MediaRow';
import { EmptyState } from '../../components/glass/EmptyState';
import { mediaApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { clearHistory, loadHistory, removeHistoryEntry, type BrowserHistoryEntry } from '../../features/browser/storage';
import { useTheme } from '../../theme/ThemeProvider';
import { domainOf, formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';

export function BrowserHistoryScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'BrowserHistory'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const client = useQueryClient();
  const [tab, setTab] = useState<'browser' | 'watch'>('watch');
  const [visits, setVisits] = useState<BrowserHistoryEntry[]>([]);

  const load = useCallback(async () => {
    setVisits(await loadHistory());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const watch = useQuery({ queryKey: qk.history, queryFn: mediaApi.history });

  return (
    <Screen
      header={<GlassHeader title="History" onBack={() => navigation.goBack()} />}
      scroll
    >
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
        <GlassChip label="Watched" selected={tab === 'watch'} onPress={() => setTab('watch')} />
        <GlassChip label="Browser" selected={tab === 'browser'} onPress={() => setTab('browser')} />
      </View>

      {tab === 'watch' ? (
        <>
          {watch.data?.items.length ? (
            <>
              <GlassCard padding={8} style={{ marginBottom: 12 }}>
                {watch.data.items.map((item) => (
                  <MediaRow
                    key={item.id}
                    media={item.media}
                    subtitle={`${formatRelative(item.watchedAt)} ago · ${item.roomId ? 'from a room' : 'solo'}`}
                    onPress={() => navigation.navigate('CreateRoom', { mediaUrl: item.media.url, title: item.media.title })}
                  />
                ))}
              </GlassCard>
              <GlassButton
                label="Clear watch history"
                size="sm"
                variant="secondary"
                onPress={() =>
                  Alert.alert('Clear history?', 'Your server-side watch history will be removed.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Clear',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await mediaApi.clearHistory();
                          void client.invalidateQueries({ queryKey: qk.history });
                        } catch (err) {
                          Alert.alert('Could not clear', (err as Error).message);
                        }
                      },
                    },
                  ])
                }
              />
            </>
          ) : (
            <EmptyState
              icon="▷"
              title="No watch history"
              body="Media you play in rooms is saved here so you can pick it up again."
              actionLabel="Find something"
              onAction={() => navigation.navigate('Main')}
            />
          )}
        </>
      ) : (
        <>
          {visits.length ? (
            <>
              <GlassCard padding={8} style={{ marginBottom: 12 }}>
                {visits.map((entry) => (
                  <View
                    key={entry.url}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>
                        {entry.title || entry.url}
                      </Text>
                      <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                        {domainOf(entry.url)} · {formatRelative(entry.visitedAt)} ago
                      </Text>
                    </View>
                    <GlassButton
                      label="Room"
                      size="sm"
                      variant="secondary"
                      onPress={() => navigation.navigate('CreateRoom', { mediaUrl: entry.url, title: entry.title })}
                    />
                    <GlassButton
                      label="✕"
                      size="sm"
                      variant="ghost"
                      onPress={async () => {
                        setVisits(await removeHistoryEntry(entry.url));
                      }}
                    />
                  </View>
                ))}
              </GlassCard>
              <GlassButton
                label="Clear browser history"
                size="sm"
                variant="secondary"
                onPress={() =>
                  Alert.alert('Clear browser history?', 'Only this device is affected.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Clear',
                      style: 'destructive',
                      onPress: async () => {
                        await clearHistory();
                        await load();
                      },
                    },
                  ])
                }
              />
            </>
          ) : (
            <EmptyState icon="⌘" title="No pages visited" body="Pages you open in the in-app browser appear here." />
          )}
        </>
      )}
    </Screen>
  );
}
