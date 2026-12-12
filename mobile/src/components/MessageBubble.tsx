import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { AlertCircle, Check, CheckCheck, Clock, File, Music, Video } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import { formatMessageTime } from '../lib/format';
import type { Message } from '../types';

const styles = StyleSheet.create({
  bubble: { overflow: 'hidden' },
});

function StatusIcon({ status, color }: { status: Message['status']; color: string }) {
  if (status === 'sending') return <Clock size={10} color={color} />;
  if (status === 'sent') return <Check size={11} color={color} />;
  if (status === 'delivered' || status === 'read') return <CheckCheck size={11} color={color} />;
  if (status === 'failed') return <AlertCircle size={11} color={color} />;
  return null;
}

export function MessageBubble({
  message,
  mine,
  showSender,
  onLongPress,
  onPressImage,
}: {
  message: Message;
  mine: boolean;
  showSender: boolean;
  onLongPress?: () => void;
  onPressImage?: (url: string) => void;
}) {
  const { theme } = useTheme();
  const { colors, radii } = theme;

  const grouped = message.reactions.reduce<Record<string, { count: number; mine: boolean }>>((acc, reaction) => {
    const entry = acc[reaction.emoji] ?? { count: 0, mine: false };
    entry.count += 1;
    entry.mine = entry.mine || reaction.mine;
    acc[reaction.emoji] = entry;
    return acc;
  }, {});

  const hasMedia = Boolean(message.mediaUrl) && message.messageType !== 'text';
  const isImage = message.messageType === 'image';

  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginBottom: 8 }}>
      {showSender && !mine ? (
        <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600', marginLeft: 10, marginBottom: 3 }}>
          {message.sender.displayName}
        </Text>
      ) : null}

      <Pressable
        onLongPress={onLongPress}
        delayLongPress={280}
        accessibilityLabel={message.deleted ? 'Deleted message' : message.content || 'Attachment'}
        style={[
          styles.bubble,
          {
            maxWidth: '82%',
            paddingHorizontal: hasMedia && isImage ? 4 : 13,
            paddingVertical: hasMedia && isImage ? 4 : 9,
            borderRadius: radii.lg,
            borderBottomRightRadius: mine ? 6 : radii.lg,
            borderBottomLeftRadius: mine ? radii.lg : 6,
            backgroundColor: mine ? colors.bubbleMine : colors.bubbleTheirs,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: mine ? 'transparent' : colors.border,
            opacity: message.status === 'sending' ? 0.7 : 1,
          },
        ]}
      >
        {message.replyTo ? (
          <View
            style={{
              borderLeftWidth: 2,
              borderLeftColor: mine ? colors.bubbleMineText : colors.accent,
              paddingLeft: 8,
              marginBottom: 6,
              opacity: 0.85,
            }}
          >
            <Text style={{ color: mine ? colors.bubbleMineText : colors.textSecondary, fontSize: 11, fontWeight: '700' }}>
              {message.replyTo.senderName}
            </Text>
            <Text numberOfLines={1} style={{ color: mine ? colors.bubbleMineText : colors.textMuted, fontSize: 11 }}>
              {message.replyTo.content || 'Attachment'}
            </Text>
          </View>
        ) : null}

        {message.deleted ? (
          <Text style={{ color: mine ? colors.bubbleMineText : colors.textMuted, fontSize: 14, fontStyle: 'italic' }}>
            Message deleted
          </Text>
        ) : null}

        {hasMedia && isImage && message.mediaUrl ? (
          <Pressable onPress={() => onPressImage?.(message.mediaUrl as string)}>
            <Image
              source={{ uri: message.mediaUrl }}
              style={{ width: 208, height: 208, borderRadius: 14, backgroundColor: colors.skeleton }}
              contentFit="cover"
              transition={160}
            />
          </Pressable>
        ) : null}

        {hasMedia && !isImage && message.mediaUrl ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 }}>
            {message.messageType === 'audio' ? (
              <Music size={16} color={mine ? colors.bubbleMineText : colors.accent} />
            ) : message.messageType === 'video' ? (
              <Video size={16} color={mine ? colors.bubbleMineText : colors.accent} />
            ) : (
              <File size={16} color={mine ? colors.bubbleMineText : colors.accent} />
            )}
            <Text numberOfLines={1} style={{ color: mine ? colors.bubbleMineText : colors.accent, fontSize: 13, fontWeight: '600' }}>
              {String((message.mediaMeta?.name as string) ?? message.mediaUrl)}
            </Text>
          </View>
        ) : null}

        {message.content ? (
          <Text
            selectable
            style={{
              color: mine ? colors.bubbleMineText : colors.bubbleTheirsText,
              fontSize: 15,
              lineHeight: 20,
              paddingHorizontal: hasMedia && isImage ? 8 : 0,
            }}
          >
            {message.content}
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 3 }}>
          {message.editedAt ? (
            <Text style={{ color: mine ? colors.bubbleMineText : colors.textMuted, fontSize: 10, opacity: 0.7 }}>
              edited
            </Text>
          ) : null}
          <Text style={{ color: mine ? colors.bubbleMineText : colors.textMuted, fontSize: 10, opacity: 0.75 }}>
            {formatMessageTime(message.createdAt)}
          </Text>
          {mine && message.status ? (
            <View style={{ opacity: 0.9 }}>
              <StatusIcon
                status={message.status}
                color={message.status === 'read' ? colors.online : colors.bubbleMineText}
              />
            </View>
          ) : null}
        </View>
      </Pressable>

      {Object.keys(grouped).length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 3, marginHorizontal: 6 }}>
          {Object.entries(grouped).map(([emoji, info]) => (
            <View
              key={emoji}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 3,
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 999,
                backgroundColor: info.mine ? colors.accentSoft : colors.glassSubtle,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: info.mine ? colors.accent : colors.border,
              }}
            >
              <Text style={{ fontSize: 11 }}>{emoji}</Text>
              <Text style={{ fontSize: 10, color: info.mine ? colors.accent : colors.textSecondary, fontWeight: '600' }}>
                {info.count}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
