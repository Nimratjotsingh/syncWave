import { Router } from 'express';
import { notificationController } from '../controllers/notification.controller';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { deviceTokenSchema } from '../validators/user.validator';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(notificationController.list));
router.get('/unread', asyncHandler(notificationController.unread));
router.post('/read-all', asyncHandler(notificationController.markAllRead));
router.post('/:id/read', asyncHandler(notificationController.markRead));
router.delete('/:id', asyncHandler(notificationController.remove));
router.post('/device', validateBody(deviceTokenSchema), asyncHandler(notificationController.registerDevice));

export default router;
