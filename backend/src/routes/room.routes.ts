import { Router } from 'express';
import { roomController } from '../controllers/room.controller';
import { requireAuth } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import type { Request, Response } from '../types/http';
import { reactionService } from '../services/reaction.service';
import {
  createRoomSchema,
  discoverRoomsSchema,
  inviteSchema,
  joinByCodeSchema,
  kickSchema,
  moderatorSchema,
  playbackCommandSchema,
  queueAddSchema,
  queueReorderSchema,
  reactionSchema,
  roomMessageSchema,
  roomReportSchema,
  transferSchema,
  updateRoomSchema,
} from '../validators/room.validator';
import { z } from 'zod';

const router = Router();
router.use(requireAuth);

/* discovery & lifecycle — static paths must come before /:id */
router.post('/', validateBody(createRoomSchema), asyncHandler(roomController.create));
router.get('/discover', validateQuery(discoverRoomsSchema), asyncHandler(roomController.discover));
router.get('/mine', asyncHandler(roomController.mine));
router.get('/friends', asyncHandler(roomController.friendsRooms));
router.get('/resolve', asyncHandler(roomController.resolveUrl));
router.post('/join', validateBody(joinByCodeSchema), asyncHandler(roomController.joinByCode));

router.get('/:id', asyncHandler(roomController.get));
router.post('/:id/join', asyncHandler(roomController.join));
router.post('/:id/leave', asyncHandler(roomController.leave));
router.patch('/:id', validateBody(updateRoomSchema), asyncHandler(roomController.update));
router.delete('/:id', asyncHandler(roomController.end));
router.post('/:id/transfer', validateBody(transferSchema), asyncHandler(roomController.transfer));
router.post('/:id/kick', validateBody(kickSchema), asyncHandler(roomController.kick));
router.post('/:id/unban', validateBody(transferSchema), asyncHandler(roomController.unban));
router.post('/:id/moderator', validateBody(moderatorSchema), asyncHandler(roomController.moderator));
router.post('/:id/invite', validateBody(inviteSchema), asyncHandler(roomController.invite));
router.get('/:id/messages', asyncHandler(roomController.messages));
router.post('/:id/messages', validateBody(roomMessageSchema), asyncHandler(roomController.sendMessage));
router.post('/:id/report', validateBody(roomReportSchema), asyncHandler(roomController.report));

/* playback */
router.get('/:id/playback', asyncHandler(roomController.playback));
router.post('/:id/playback', validateBody(playbackCommandSchema), asyncHandler(roomController.controlPlayback));
router.get('/:id/playback/tick', asyncHandler(roomController.reconcile));
router.get('/:id/reactions', asyncHandler(roomController.reactions));
router.post(
  '/:id/reactions',
  validateBody(reactionSchema),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json({
      success: true,
      data: await reactionService.send(req.params.id, req.auth!.userId, req.body.emoji),
    });
  }),
);

/* queue */
router.get('/:id/queue', asyncHandler(roomController.queue));
router.post('/:id/queue', validateBody(queueAddSchema), asyncHandler(roomController.queueAdd));
router.delete('/:id/queue/:itemId', asyncHandler(roomController.queueRemove));
router.post('/:id/queue/:itemId/vote', asyncHandler(roomController.queueVote));
router.post('/:id/queue/reorder', validateBody(queueReorderSchema), asyncHandler(roomController.queueReorder));
router.delete('/:id/queue', asyncHandler(roomController.queueClear));
router.post('/:id/queue/next', asyncHandler(roomController.queueNext));
router.post(
  '/:id/queue/state',
  validateBody(z.object({ state: z.enum(['playing', 'paused']) })),
  asyncHandler(roomController.queuePlayback),
);

export default router;
