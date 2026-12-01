import { Router } from 'express';
import { userController } from '../controllers/user.controller';
import { requireAuth } from '../middleware/auth';
import { uploadLimiter } from '../middleware/rateLimit';
import { upload } from '../services/storage.service';
import { asyncHandler } from '../utils/asyncHandler';
import {
  deleteAccountSchema,
  friendRequestSchema,
  friendRespondSchema,
  searchUsersSchema,
  updateMeSchema,
} from '../validators/user.validator';
import { validateBody, validateQuery } from '../middleware/validate';

const router = Router();
router.use(requireAuth);

router.get('/me', asyncHandler(userController.me));
router.patch('/me', validateBody(updateMeSchema), asyncHandler(userController.updateMe));
router.delete('/me', validateBody(deleteAccountSchema), asyncHandler(userController.deleteAccount));
router.post('/me/avatar', uploadLimiter, upload.single('file'), asyncHandler(userController.uploadAvatar));

router.get('/search', validateQuery(searchUsersSchema), asyncHandler(userController.search));
router.get('/me/friends', asyncHandler(userController.friends));
router.get('/me/friend-requests', asyncHandler(userController.friendRequests));
router.get('/me/blocked', asyncHandler(userController.blocked));

router.post('/friends/request', validateBody(friendRequestSchema), asyncHandler(userController.sendFriendRequest));
router.post(
  '/friends/respond',
  validateBody(friendRespondSchema),
  asyncHandler(userController.respondFriendRequest),
);
router.delete('/friends/requests/:id', asyncHandler(userController.cancelFriendRequest));
router.delete('/friends/:id', asyncHandler(userController.removeFriend));

router.post('/:id/block', asyncHandler(userController.block));
router.delete('/:id/block', asyncHandler(userController.unblock));
router.get('/:id', asyncHandler(userController.get));

export default router;
