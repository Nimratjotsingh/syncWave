import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image as RNImage,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import { ImagePlus, Info, Paperclip, Send, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassHeader } from '../../components/glass/GlassHeader';
import { GlassSurface } from '../../components/glass/GlassSurface';
import { GlassBottomSheet } from '../../components/glass/GlassBottomSheet';
import { GlassButton } from '../../components/glass/GlassButton';
import { GlassInput } from '../../components/glass/GlassInput';
import { GlassModal } from '../../components/glass/GlassModal';
import { MessageBubble } from '../../components/MessageBubble';
import { EmojiPicker } from '../../components/EmojiPicker';
import { FullScreenEmoji } from '../../components/FullScreenEmoji';
import { ConnectionBanner } from '../../components/ConnectionBanner';
import { useConnectionStatus } from '../../hooks/useConnectionStatus';
import { ScreenBackground } from '../../components/glass/ScreenBackground';
import { chatApi, uploadApi } from '../../api/endpoints';
import { qk } from '../../api/queryClient';
import { useAuthStore } from '../../store/authStore';
import { getSocket, socketEmit, socketRequest } from '../../realtime/socket';
import { useTheme } from '../../theme/ThemeProvider';
import { dayLabel } from '../../lib/format';
import type { RootStackParamList } from '../../navigation/types';
import type { Message } from '../../types';

type Props = NativeStackScreenProps<RootStackParamList, 'Chat'>;

function clientId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function ChatScreen({ route, navigation }: Props) {
  const { conversationId, title, type } = route.params;
  const { theme } = useTheme();
  const { colors, radii } = theme;
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.user?.id);
  const client = useQueryClient();
  const scroller = useRef<ScrollViewInstance>(null);

  const [older, setOlder] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [pending, setPending] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [selected, setSelected] = useState<Message | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [typingNames, setTypingNames] = useState<string[]>([]);
  const [bigEmoji, setBigEmoji] = useState<{ emoji: string; key: number } | null>(null);
  const connection = useConnectionStatus();
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<Message | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const typingSentAt = useRef(0);

  const messages = useQuery({
    queryKey: qk.messages(conversationId),
    queryFn: () => chatApi.messages(conversationId),
    staleTime: 5_000,
  });

  useEffect(() => {
    void chatApi.read(conversationId).catch(() => undefined);
  }, [conversationId]);

  useEffect(() => {
    if (!bigEmoji) return;
    const timer = setTimeout(() => setBigEmoji(null), 1600);
    return () => clearTimeout(timer);
  }, [bigEmoji]);

  useEffect(() => {
    if (cursor === undefined && messages.data) setCursor(messages.data.nextCursor ?? null);
  }, [cursor, messages.data]);

  // A conversation created after the socket connected is not in its room yet;
  // without this, live messages (and the chat list preview) never arrive.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const join = () => {
      void socketRequest('conversation:join', { conversationId }).catch(() => undefined);
    };
    if (socket.connected) join();
    socket.on('connect', join);
    return () => {
      socket.off('connect', join);
    };
  }, [conversationId]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onStart = (payload: { conversationId: string; userId?: string; username?: string }) => {
      if (payload.conversationId !== conversationId || payload.userId === userId) return;
      setTypingNames((names) =>
        names.includes(payload.username ?? '') ? names : [...names, payload.username ?? 'Someone'],
      );
      setTimeout(() => {
        setTypingNames((names) => names.filter((name) => name !== (payload.username ?? 'Someone')));
      }, 3200);
    };
    socket.on('typing:start', onStart);
    return () => {
      socket.off('typing:start', onStart);
    };
  }, [conversationId, userId]);

  const all = useMemo(() => {
    const merged = [...older, ...(messages.data?.items ?? []), ...pending];
    const seen = new Set<string>();
    return merged.filter((message) => {
      const key = message.id || message.clientId || '';
      if (key && seen.has(key)) return false;
      if (key) seen.add(key);
      return true;
    });
  }, [older, messages.data, pending]);

  const loadOlder = useCallback(async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await chatApi.messages(conversationId, cursor);
      setOlder((current) => [...page.items, ...current]);
      setCursor(page.nextCursor ?? null);
    } catch (err) {
      Alert.alert('Could not load messages', (err as Error).message);
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, cursor, loadingOlder]);

  const emitTyping = (text: string) => {
    setDraft(text);
    const now = Date.now();
    if (text && now - typingSentAt.current > 2500) {
      typingSentAt.current = now;
      socketEmit('typing:start', { conversationId });
    }
  };

  const deliver = async (input: {
    content?: string;
    messageType?: string;
    mediaUrl?: string;
    mediaMeta?: Record<string, unknown>;
  }) => {
    const cid = clientId();
    const optimistic: Message = {
      id: cid,
      clientId: cid,
      conversationId,
      sender: {
        id: userId ?? 'me',
        username: '',
        displayName: 'You',
      },
      messageType: (input.messageType as Message['messageType']) ?? 'text',
      content: input.content ?? '',
      mediaUrl: input.mediaUrl ?? null,
      mediaMeta: input.mediaMeta ?? null,
      replyTo: replyTo
        ? {
            messageId: replyTo.id,
            senderId: replyTo.sender.id,
            senderName: replyTo.sender.displayName,
            content: replyTo.content,
            messageType: replyTo.messageType,
          }
        : null,
      reactions: [],
      deliveredTo: [],
      readBy: [],
      pinned: false,
      deleted: false,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };

    setPending((current) => [...current, optimistic]);
    setReplyTo(null);

    try {
      const saved = await chatApi.send({
        conversationId,
        content: input.content,
        messageType: input.messageType,
        mediaUrl: input.mediaUrl,
        mediaMeta: input.mediaMeta,
        replyToId: replyTo?.id,
        clientId: cid,
      });
      setPending((current) => current.filter((message) => message.clientId !== cid));
      client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
        qk.messages(conversationId),
        (current: { items: Message[]; nextCursor?: string | null } | undefined) => {
          if (!current) return { items: [saved] };
          if (current.items.some((message: Message) => message.id === saved.id)) return current;
          return { ...current, items: [...current.items, saved] };
        },
      );
      void client.invalidateQueries({ queryKey: qk.conversations() });
    } catch (err) {
      setPending((current) =>
        current.map((message) => (message.clientId === cid ? { ...message, status: 'failed' } : message)),
      );
      Alert.alert('Message not sent', (err as Error).message);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    socketEmit('typing:stop', { conversationId });
    await deliver({ content: text, messageType: 'text' });
  };

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access in system settings to share images.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const uploaded = await uploadApi.file({
        uri: asset.uri,
        name: asset.fileName ?? `photo-${Date.now()}.jpg`,
        type: asset.mimeType ?? 'image/jpeg',
      });
      await deliver({ messageType: 'image', mediaUrl: uploaded.url, mediaMeta: { name: uploaded.name, size: uploaded.size } });
    } catch (err) {
      Alert.alert('Upload failed', (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const uploaded = await uploadApi.file({
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType ?? 'application/octet-stream',
      });
      const isAudio = (asset.mimeType ?? '').startsWith('audio/');
      const isVideo = (asset.mimeType ?? '').startsWith('video/');
      await deliver({
        messageType: isAudio ? 'audio' : isVideo ? 'video' : 'file',
        mediaUrl: uploaded.url,
        mediaMeta: { name: uploaded.name, size: uploaded.size, mime: uploaded.mime },
      });
    } catch (err) {
      Alert.alert('Upload failed', (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const react = async (emoji: string) => {
    if (!selected || selected.id === selected.clientId) return;
    setShowEmoji(false);
    setBigEmoji({ emoji, key: Date.now() });
    try {
      const result = await chatApi.react(selected.id, emoji);
      const targetId = selected.id;
      client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
        qk.messages(conversationId),
        (current: { items: Message[]; nextCursor?: string | null } | undefined) =>
          current
            ? {
                ...current,
                items: current.items.map((message: Message) =>
                  message.id === targetId ? { ...message, reactions: result.reactions } : message,
                ),
              }
            : current,
      );
      setSelected(null);
    } catch (err) {
      Alert.alert('Could not react', (err as Error).message);
    }
  };

  return (
    <ScreenBackground>
      <GlassHeader
        title={title ?? 'Chat'}
        subtitle={type === 'group' ? 'Group chat' : undefined}
        onBack={() => navigation.goBack()}
        right={
          <Pressable onPress={() => navigation.navigate('ChatDetails', { conversationId })} hitSlop={8} accessibilityLabel="Chat details">
            <Info size={20} color={colors.textSecondary} />
          </Pressable>
        }
      />

      <ConnectionBanner status={connection} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
      <ScrollView
        ref={scroller}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12 }}
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {cursor ? (
          <View style={{ alignItems: 'center', marginBottom: 12 }}>
            <GlassButton
              label={loadingOlder ? 'Loading…' : 'Load earlier messages'}
              size="sm"
              variant="secondary"
              loading={loadingOlder}
              onPress={loadOlder}
            />
          </View>
        ) : null}

        {messages.isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : null}

        {all.map((message, index) => {
          const previous = all[index - 1];
          const newDay = !previous || dayLabel(previous.createdAt) !== dayLabel(message.createdAt);
          const mine = message.sender.id === userId;
          return (
            <View key={message.id || message.clientId}>
              {newDay ? (
                <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700', textAlign: 'center', marginVertical: 10 }}>
                  {dayLabel(message.createdAt).toUpperCase()}
                </Text>
              ) : null}
              {message.messageType === 'system' ? (
                <Text style={{ color: colors.textMuted, fontSize: 11, textAlign: 'center', marginVertical: 6 }}>
                  {message.content}
                </Text>
              ) : (
                <MessageBubble
                  message={message}
                  mine={mine}
                  showSender={type === 'group' && (!previous || previous.sender.id !== message.sender.id)}
                  onLongPress={() => setSelected(message)}
                  onPressImage={setPreview}
                />
              )}
            </View>
          );
        })}
      </ScrollView>

      {typingNames.length ? (
        <Text style={{ color: colors.textMuted, fontSize: 11, paddingHorizontal: 16, paddingBottom: 4 }}>
          {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing…
        </Text>
      ) : null}

      {replyTo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
          <View style={{ flex: 1, borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: 8 }}>
            <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
              Replying to {replyTo.sender.displayName}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 11 }}>
              {replyTo.content || 'Attachment'}
            </Text>
          </View>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={8} accessibilityLabel="Cancel reply">
            <X size={16} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 8,
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 10),
          backgroundColor: colors.tabBar,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
        }}
      >
        <Pressable onPress={pickImage} disabled={uploading} hitSlop={6} accessibilityLabel="Send photo" style={styles.tool}>
          {uploading ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <ImagePlus size={19} color={colors.textSecondary} />
          )}
        </Pressable>
        <Pressable onPress={pickFile} disabled={uploading} hitSlop={6} accessibilityLabel="Send file" style={styles.tool}>
          <Paperclip size={18} color={colors.textSecondary} />
        </Pressable>
        <View
          style={{
            flex: 1,
            minHeight: 40,
            maxHeight: 120,
            borderRadius: radii.lg,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            backgroundColor: colors.inputBackground,
            paddingHorizontal: 12,
            justifyContent: 'center',
          }}
        >
          <TextInput
            value={draft}
            onChangeText={emitTyping}
            placeholder="Message"
            placeholderTextColor={colors.textMuted}
            multiline
            style={{ color: colors.text, fontSize: 15, paddingVertical: 8, maxHeight: 108 }}
            accessibilityLabel="Message"
          />
        </View>
        <Pressable
          onPress={send}
          disabled={!draft.trim()}
          accessibilityLabel="Send message"
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: draft.trim() ? colors.text : colors.glassSubtle,
          }}
        >
          <Send size={17} color={draft.trim() ? colors.textInverse : colors.textMuted} />
        </Pressable>
      </View>
      </KeyboardAvoidingView>

      <GlassBottomSheet
        visible={selected !== null}
        onClose={() => {
          setShowEmoji(false);
          setSelected(null);
        }}
        title={showEmoji ? 'Add a reaction' : 'Message'}
        heightRatio={showEmoji ? 0.62 : 0.46}
      >
        {showEmoji ? (
          <View style={{ flex: 1, paddingHorizontal: 20, paddingBottom: 20 }}>
            <EmojiPicker onSelect={react} columns={7} />
          </View>
        ) : (
        <View style={{ paddingHorizontal: 20, gap: 4 }}>
          <SheetAction
            label="React"
            onPress={() => setShowEmoji(true)}
          />
          <SheetAction
            label="Reply"
            onPress={() => {
              setReplyTo(selected);
              setSelected(null);
            }}
          />
          <SheetAction
            label="Copy text"
            disabled={!selected?.content}
            onPress={async () => {
              if (selected?.content) await Clipboard.setStringAsync(selected.content);
              setSelected(null);
            }}
          />
          {selected && selected.sender.id === userId && selected.messageType === 'text' && !selected.deleted ? (
            <SheetAction
              label="Edit message"
              onPress={() => {
                setEditing(selected);
                setEditText(selected.content);
                setSelected(null);
              }}
            />
          ) : null}
          {selected?.sender.id === userId ? (
            <SheetAction
              label="Delete for everyone"
              destructive
              onPress={async () => {
                if (!selected) return;
                const target = selected;
                setSelected(null);
                try {
                  await chatApi.remove(target.id, 'everyone');
                  client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
                    qk.messages(conversationId),
                    (current: { items: Message[]; nextCursor?: string | null } | undefined) =>
                      current
                        ? {
                            ...current,
                            items: current.items.map((message: Message) =>
                              message.id === target.id ? { ...message, deleted: true, content: '', mediaUrl: null } : message,
                            ),
                          }
                        : current,
                  );
                } catch (err) {
                  Alert.alert('Could not delete', (err as Error).message);
                }
              }}
            />
          ) : null}
        </View>
        )}
      </GlassBottomSheet>

      <GlassModal
        visible={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit message"
        confirmLabel="Save"
        loading={savingEdit}
        onConfirm={async () => {
          if (!editing || !editText.trim()) return;
          setSavingEdit(true);
          try {
            const updated = await chatApi.edit(editing.id, editText.trim());
            client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
              qk.messages(conversationId),
              (current: { items: Message[]; nextCursor?: string | null } | undefined) =>
                current
                  ? {
                      ...current,
                      items: current.items.map((message: Message) => (message.id === updated.id ? updated : message)),
                    }
                  : current,
            );
            setEditing(null);
          } catch (err) {
            Alert.alert('Could not edit', (err as Error).message);
          } finally {
            setSavingEdit(false);
          }
        }}
      >
        <GlassInput label="Message" value={editText} onChangeText={setEditText} multiline autoFocus />
      </GlassModal>

      <Modal visible={preview !== null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <Pressable style={styles.preview} onPress={() => setPreview(null)} accessibilityLabel="Close image">
          {preview ? <RNImage source={{ uri: preview }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>

      {bigEmoji ? <FullScreenEmoji key={bigEmoji.key} emoji={bigEmoji.emoji} /> : null}
    </ScreenBackground>
  );
}

function SheetAction({
  label,
  onPress,
  destructive,
  disabled,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const { colors } = theme;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        paddingVertical: 14,
        paddingHorizontal: 6,
        borderRadius: 12,
        backgroundColor: pressed ? colors.glassSubtle : 'transparent',
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Text style={{ color: destructive ? colors.danger : colors.text, fontSize: 15, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tool: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  preview: { flex: 1, backgroundColor: '#000' },
});
