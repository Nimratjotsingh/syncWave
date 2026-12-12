import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassCard } from '../../components/glass/GlassCard';
import { Avatar } from '../../components/glass/Avatar';
import { EmptyState } from '../../components/glass/EmptyState';
import { SkeletonList } from '../../components/glass/Skeleton';
import { chatApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../theme/ThemeProvider';
import { formatRelative } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';
import type { Conversation } from '../../types';
import {UserPlus,Search} from 'lucide-react-native'

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** Private conversations are named after the other participant. */
function conversationTitle(conversation: Conversation, viewerId?: string): string {
  if (conversation.type === 'group') return conversation.groupName || conversation.title || 'Group chat';
  const other = conversation.participants.find((participant) => {
    const id = typeof participant === 'string' ? participant : participant.id;
    return id !== viewerId;
  });
  if (other && typeof other !== 'string') return other.displayName || `@${other.username}`;
  return conversation.title || 'Direct message';
}

function conversationAvatar(conversation: Conversation, viewerId?: string): string | undefined {
  if (conversation.type === 'group') return conversation.groupAvatar;
  const other = conversation.participants.find((participant) => {
    const id = typeof participant === 'string' ? participant : participant.id;
    return id !== viewerId;
  });
  return other && typeof other !== 'string' ? other.avatar : undefined;
}

export function ChatsScreen() {
  const navigation = useNavigation<Nav>();
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const userId = useAuthStore((s) => s.user?.id);
  const [query, setQuery] = useState('');

  const conversations = useQuery({ queryKey: qk.conversations(false), queryFn: () => chatApi.conversations(false) });

  const items = useMemo(() => {
    const list = conversations.data?.items ?? [];
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? list.filter((conversation) => conversationTitle(conversation, userId).toLowerCase().includes(needle))
      : list;
    return [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [conversations.data, query, userId]);

  return (
    <Screen
      header={
        <GlassHeader
          title="Chats"
          right={
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <TouchableOpacity onPress={() => navigation.navigate('FriendRequests')} hitSlop={8} accessibilityLabel="Friend requests">
                <UserPlus color={theme.scheme === 'light'? 'black' : 'white'}/>
              </TouchableOpacity>
              <Pressable onPress={() => navigation.navigate('SearchUsers')} hitSlop={8} accessibilityLabel="Find people">
                <Search color={theme.scheme === 'light'? 'black' : 'white'}/>
              </Pressable>
            </View>
          }
        />
      }
      bottomInset={false}
    >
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
          marginBottom: 12,
          height: 42,
        }}
      >
        <Text style={{ color: colors.textMuted }}>⌕</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search conversations"
          placeholderTextColor={colors.textMuted}
          style={{ flex: 1, color: colors.text, fontSize: 14 }}
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>

      <View style={{ flex: 1, paddingBottom: 96 }}>
        {conversations.isLoading ? (
          <SkeletonList count={6} height={64} />
        ) : items.length ? (
          <GlassCard padding={6}>
            {items.map((conversation) => {
              const title = conversationTitle(conversation, userId);
              return (
                <Pressable
                  key={conversation.id}
                  onPress={() =>
                    navigation.navigate('Chat', {
                      conversationId: conversation.id,
                      title,
                      type: conversation.type,
                    })
                  }
                  style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }}>
                    <Avatar uri={conversationAvatar(conversation, userId)} name={title} size={46} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' }}>
                          {title}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 10 }}>{formatRelative(conversation.updatedAt)}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                        <Text numberOfLines={1} style={{ flex: 1, color: colors.textMuted, fontSize: 12 }}>
                          {conversation.lastMessage
                            ? conversation.lastMessage.messageType === 'text'
                              ? conversation.lastMessage.content
                              : `Sent ${conversation.lastMessage.messageType}`
                            : 'No messages yet'}
                        </Text>
                        {conversation.unreadCount > 0 ? (
                          <View
                            style={{
                              minWidth: 18,
                              height: 18,
                              borderRadius: 9,
                              paddingHorizontal: 5,
                              backgroundColor: colors.accent,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Text style={{ color: colors.accentText, fontSize: 10, fontWeight: '700' }}>
                              {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                            </Text>
                          </View>
                        ) : conversation.muted ? (
                          <Text style={{ color: colors.textMuted, fontSize: 10 }}>muted</Text>
                        ) : null}
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </GlassCard>
        ) : (
          <EmptyState
            icon={<UserPlus/>}
            title={query ? 'No matches' : 'No conversations yet'}
            body={query ? 'Try another name.' : 'Add a friend, then start a private chat or a group.'}
            actionLabel="Find people"
            onAction={() => navigation.navigate('SearchUsers')}
          />
        )}
      </View>
    </Screen>
  );
}
