import { z } from 'zod';

export const mediaRefSchema = z.object({
  url: z.string().max(2000).optional(),
  mediaId: z.string().max(2000).optional(),
  title: z.string().max(300).optional(),
  thumbnail: z.string().url().max(1000).optional(),
  mediaType: z.enum(['video', 'audio']).optional(),
});

export const createRoomSchema = z
  .object({
    name: z.string().min(1).max(80),
    description: z.string().max(500).optional(),
    category: z.enum(['movies', 'tv', 'music', 'education', 'gaming', 'sports', 'other']).optional(),
    language: z.string().max(12).optional(),
    privacy: z.enum(['public', 'private', 'friends', 'invite']).optional(),
    maximumParticipants: z.number().int().min(2).max(500).optional(),
    thumbnail: z.string().url().max(1000).optional(),
    media: mediaRefSchema.optional(),
  })
  .strict();

export const updateRoomSchema = z
  .object({
    name: z.string().min(1).max(80).optional(),
    description: z.string().max(500).optional(),
    category: z.enum(['movies', 'tv', 'music', 'education', 'gaming', 'sports', 'other']).optional(),
    language: z.string().max(12).optional(),
    thumbnail: z.string().url().max(1000).optional(),
    privacy: z.enum(['public', 'private', 'friends', 'invite']).optional(),
    isLocked: z.boolean().optional(),
    maximumParticipants: z.number().int().min(2).max(500).optional(),
    roomPermissions: z
      .object({
        everyoneControls: z.boolean().optional(),
        addPermission: z.enum(['everyone', 'friends', 'moderators', 'host']).optional(),
        everyoneCanVote: z.boolean().optional(),
        hostOnlyQueueManagement: z.boolean().optional(),
      })
      .optional(),
  })
  .strict();

export const discoverRoomsSchema = z.object({
  q: z.string().max(60).optional(),
  category: z.enum(['movies', 'tv', 'music', 'education', 'gaming', 'sports', 'other']).optional(),
  mediaType: z.enum(['video', 'audio']).optional(),
  language: z.string().max(12).optional(),
  sort: z.enum(['trending', 'recent', 'active']).optional(),
  minParticipants: z.coerce.number().int().min(2).optional(),
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const joinByCodeSchema = z.object({
  code: z.string().min(4).max(12),
});

export const inviteSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(30),
});

export const kickSchema = z.object({
  userId: z.string().min(1),
  ban: z.boolean().optional(),
});

export const transferSchema = z.object({
  userId: z.string().min(1),
});

export const moderatorSchema = z.object({
  userId: z.string().min(1),
  moderator: z.boolean(),
});

export const roomMessageSchema = z
  .object({
    content: z.string().max(2000).optional(),
    messageType: z.enum(['text', 'image', 'audio', 'video', 'file']).optional(),
    mediaUrl: z.string().url().max(1000).optional(),
    clientId: z.string().min(1).max(80).optional(),
  })
  .refine((v) => Boolean(v.content?.trim() || v.mediaUrl), {
    message: 'Message content or media is required',
  });

export const roomReportSchema = z.object({
  targetUserId: z.string().optional(),
  reason: z.enum(['harassment', 'spam', 'inappropriate_content', 'copyright', 'hate_speech', 'other']),
  description: z.string().max(1000).optional(),
});

export const queueAddSchema = mediaRefSchema.refine((v) => Boolean(v.url || v.mediaId), {
  message: 'A media URL or id is required',
});

export const queueReorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).max(200),
});

export const playbackCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('play'), position: z.number().min(0).optional(), revision: z.number().int().optional() }),
  z.object({ type: z.literal('pause'), position: z.number().min(0).optional(), revision: z.number().int().optional() }),
  z.object({ type: z.literal('seek'), position: z.number().min(0), revision: z.number().int().optional() }),
  z.object({ type: z.literal('speed'), rate: z.number().min(0.25).max(4), revision: z.number().int().optional() }),
  z.object({ type: z.literal('media-change'), url: z.string().min(1).optional(), mediaId: z.string().min(1).optional(), revision: z.number().int().optional() }),
]);

export const reactionSchema = z.object({
  emoji: z.string().min(1).max(16),
});

export const historySchema = z.object({
  media: mediaRefSchema,
  roomId: z.string().optional(),
  position: z.number().min(0).optional(),
});

export const playlistCreateSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(500).optional(),
  visibility: z.enum(['private', 'friends', 'public']).optional(),
});

export const playlistTrackSchema = z.object({
  url: z.string().min(1).max(2000),
});

export const youtubeSearchSchema = z.object({
  q: z.string().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(30).optional(),
  type: z.enum(['video', 'audio']).optional(),
});
