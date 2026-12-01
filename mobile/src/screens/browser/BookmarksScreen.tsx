import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { GlassButton } from '../../components/glass/GlassButton';
import { EmptyState } from '../../components/glass/EmptyState';
import { loadBookmarks, removeBookmark, type BrowserBookmark } from '../../features/browser/storage';
import { useTheme } from '../../theme/ThemeProvider';
import { domainOf, formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';

export function BookmarksScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Bookmarks'>) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [items, setItems] = useState<BrowserBookmark[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setItems(await loadBookmarks());
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen header={<GlassHeader title="Bookmarks" onBack={() => navigation.goBack()} />} scroll>
      {loading ? (
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>Loading…</Text>
      ) : items.length ? (
        <GlassCard padding={8}>
          {items.map((bookmark) => (
            <View key={bookmark.url} style={{ paddingVertical: 10, gap: 8 }}>
              <View>
                <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
                  {bookmark.title || bookmark.url}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                  {domainOf(bookmark.url)} · saved {formatRelative(bookmark.createdAt)} ago
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <GlassButton label="Open" size="sm" variant="secondary" onPress={() => void Linking.openURL(bookmark.url)} />
                <GlassButton
                  label="Watch together"
                  size="sm"
                  onPress={() => navigation.navigate('CreateRoom', { mediaUrl: bookmark.url, title: bookmark.title })}
                />
                <GlassButton
                  label="✕"
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    Alert.alert('Remove bookmark?', bookmark.url, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Remove',
                        style: 'destructive',
                        onPress: async () => setItems(await removeBookmark(bookmark.url)),
                      },
                    ]);
                  }}
                />
              </View>
            </View>
          ))}
        </GlassCard>
      ) : (
        <EmptyState
          icon="☆"
          title="No bookmarks"
          body="Save pages from the in-app browser to find them here."
          actionLabel="Open browser"
          onAction={() => navigation.navigate('Main')}
        />
      )}
    </Screen>
  );
}
