import { z } from 'zod';

export const updateMeSchema = z
  .object({
    displayName: z.string().min(1).max(48).optional(),
    bio: z.string().max(280).optional(),
    avatar: z.string().url().max(1000).optional(),
    settings: z
      .object({
        theme: z.enum(['system', 'light', 'dark']).optional(),
        notifications: z
          .object({
            messages: z.boolean().optional(),
            friendRequests: z.boolean().optional(),
            roomInvites: z.boolean().optional(),
            roomActivity: z.boolean().optional(),
            pushEnabled: z.boolean().optional(),
          })
          .optional(),
        privacy: z
          .object({
            showOnlineStatus: z.boolean().optional(),
            showLastSeen: z.boolean().optional(),
            shareWatchHistory: z.boolean().optional(),
            allowRoomInvitesFrom: z.enum(['everyone', 'friends', 'nobody']).optional(),
            discoverableByUsername: z.boolean().optional(),
          })
          .optional(),
      })
      .optional(),
  })
  .strict();

export const searchUsersSchema = z.object({
  q: z.string().min(1).max(60),
  limit: z.coerce.number().int().min(1).max(30).optional(),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(72),
});

export const friendRequestSchema = z.object({
  userId: z.string().min(1),
  message: z.string().max(200).optional(),
});

export const friendRespondSchema = z.object({
  requestId: z.string().min(1),
  action: z.enum(['accept', 'reject']),
});

export const deviceTokenSchema = z.object({
  token: z.string().min(8).max(300),
  platform: z.enum(['ios', 'android']).optional(),
});
