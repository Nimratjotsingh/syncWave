import { Router } from 'express';
import adminRoutes from './admin.routes';
import authRoutes from './auth.routes';
import userRoutes from './user.routes';
import chatRoutes from './chat.routes';
import roomRoutes from './room.routes';
import mediaRoutes from './media.routes';
import notificationRoutes from './notification.routes';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { storeFile, upload } from '../services/storage.service';
import { authId } from '../middleware/auth';
import { badRequest } from '../utils/errors';
import { uploadLimiter } from '../middleware/rateLimit';
import { mediaService } from '../services/media.service';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok', time: new Date().toISOString() } });
});

router.use('/auth', authRoutes);
router.use('/admin', adminRoutes);
router.use('/users', userRoutes);
router.use('/', chatRoutes); // /conversations, /messages
router.use('/rooms', roomRoutes);
router.use('/media', mediaRoutes);
router.use('/notifications', notificationRoutes);

/** Generic authenticated upload for chat attachments, avatars and room media. */
router.post(
  '/uploads',
  requireAuth,
  uploadLimiter,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw badRequest('Attach a file in the "file" field');
    const stored = await storeFile(req.file, authId(req));
    res.status(201).json({ success: true, data: stored });
  }),
);

/** Convenience endpoint the mobile browser uses to classify a pasted URL. */
router.get(
  '/resolve',
  requireAuth,
  asyncHandler(async (req, res) => {
    const url = String(req.query.url ?? '');
    if (!url) throw badRequest('url is required');
    res.json({ success: true, data: await mediaService.includeBrowserUrl(url) });
  }),
);

export default router;
