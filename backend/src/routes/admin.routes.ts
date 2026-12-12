import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
router.use(requireAuth, requireAdmin);

router.get('/overview', asyncHandler(adminController.overview));

router.get('/users', asyncHandler(adminController.users));
router.patch('/users/:id', asyncHandler(adminController.updateUser));

router.get('/rooms', asyncHandler(adminController.rooms));
router.post('/rooms/:id/end', asyncHandler(adminController.endRoom));

router.get('/reports', asyncHandler(adminController.reports));
router.patch('/reports/:id', asyncHandler(adminController.updateReport));

router.get('/audit', asyncHandler(adminController.audit));

export default router;
