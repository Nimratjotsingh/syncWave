import { z } from 'zod';

export const createConversationSchema = z.union([
  z.object({
    type: z.literal('private'),
    participantId: z.string().min(1),
  }),
  z.object({
    type: z.literal('group'),
    name: z.string().min(1).max(60),
    participantIds: z.array(z.string().min(1)).min(1).max(100),
    avatar: z.string().url().max(1000).optional(),
  }),
]);

export const messageTypeSchema = z.enum(['text', 'image', 'video', 'audio', 'file']);

export const sendMessageSchema = z
  .object({
    conversationId: z.string().min(1),
    clientId: z.string().min(1).max(80).optional(),
    messageType: messageTypeSchema.optional(),
    content: z.string().max(4000).optional(),
    mediaUrl: z.string().url().max(1000).optional(),
    mediaMeta: z
      .object({
        name: z.string().max(200).optional(),
        mime: z.string().max(120).optional(),
        size: z.number().nonnegative().optional(),
        duration: z.number().nonnegative().optional(),
        width: z.number().nonnegative().optional(),
        height: z.number().nonnegative().optional(),
        url: z.string().url().max(1000).optional(),
        thumbnail: z.string().url().max(1000).optional(),
      })
      .optional(),
    replyToId: z.string().min(1).optional(),
  })
  .refine(
    (v) => (v.messageType ?? 'text') !== 'text' || Boolean(v.content && v.content.trim()),
    { message: 'Message content is required', path: ['content'] },
  )
  .refine((v) => (v.messageType ?? 'text') === 'text' || Boolean(v.mediaUrl), {
    message: 'Media URL is required for media messages',
    path: ['mediaUrl'],
  });

export const editMessageSchema = z.object({
  content: z.string().min(1).max(4000),
});

export const deleteMessageSchema = z.object({
  scope: z.enum(['me', 'everyone']).default('me'),
});

export const reactionSchema = z.object({
  emoji: z.string().min(1).max(16),
});

export const messageListSchema = z.object({
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const searchMessagesSchema = z.object({
  q: z.string().min(2).max(80),
  conversationId: z.string().optional(),
});

export const forwardMessageSchema = z.object({
  conversationIds: z.array(z.string().min(1)).min(1).max(5),
});

export const pinMessageSchema = z.object({
  pinned: z.boolean(),
});

export const conversationFlagSchema = z.object({
  flag: z.enum(['mute', 'archive', 'pin']),
});

export const updateGroupSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  avatar: z.string().url().max(1000).optional(),
  addParticipantIds: z.array(z.string()).max(50).optional(),
  removeParticipantIds: z.array(z.string()).max(50).optional(),
});

export const markReadSchema = z.object({
  upToMessageId: z.string().optional(),
});
