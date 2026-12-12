import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { authLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  forgotPasswordSchema,
  googleAuthSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from '../validators/auth.validator';

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), asyncHandler(authController.register));
router.post('/login', authLimiter, validateBody(loginSchema), asyncHandler(authController.login));
router.post('/google', authLimiter, validateBody(googleAuthSchema), asyncHandler(authController.google));
router.post('/refresh', validateBody(refreshSchema), asyncHandler(authController.refresh));
router.post('/logout', requireAuth, validateBody(logoutSchema), asyncHandler(authController.logout));
router.post(
  '/forgot-password',
  authLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(authController.forgotPassword),
);
router.post(
  '/reset-password',
  authLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(authController.resetPassword),
);
router.post('/verify-email', authLimiter, validateBody(verifyEmailSchema), asyncHandler(authController.verifyEmail));
router.post(
  '/resend-verification',
  authLimiter,
  validateBody(resendVerificationSchema),
  asyncHandler(authController.resendVerification),
);
router.get('/sessions', requireAuth, asyncHandler(authController.sessions));
router.delete('/sessions/:id', requireAuth, asyncHandler(authController.revokeSession));

export default router;
