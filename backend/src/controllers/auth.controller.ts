import type { Request, Response } from '../types/http';
import { authService } from '../services/auth.service';
import { authId } from '../middleware/auth';
import type { LoginInput, RegisterInput, ResetPasswordInput } from '../validators/auth.validator';

const meta = (req: Request) => ({
  userAgent: req.get('user-agent') ?? undefined,
  ip: req.ip,
});

export const authController = {
  async register(req: Request, res: Response) {
    const body = req.body as RegisterInput;
    const result = await authService.register({
      email: body.email,
      password: body.password,
      username: body.username,
      displayName: body.displayName,
    });
    res.status(201).json({
      success: true,
      data: result,
      message: 'Account created. Check your email for the 6-digit code.',
    });
  },

  async login(req: Request, res: Response) {
    const { email, password } = req.body as LoginInput;
    const result = await authService.login(email, password, meta(req));
    res.json({ success: true, data: result });
  },

  async google(req: Request, res: Response) {
    const result = await authService.loginWithGoogle(req.body.idToken, meta(req));
    res.json({ success: true, data: result });
  },

  async refresh(req: Request, res: Response) {
    const result = await authService.refresh(req.body.refreshToken, meta(req));
    res.json({ success: true, data: result });
  },

  async logout(req: Request, res: Response) {
    await authService.logout(req.body.refreshToken, authId(req), Boolean(req.body.allDevices));
    res.json({ success: true, data: { loggedOut: true } });
  },

  async forgotPassword(req: Request, res: Response) {
    const result = await authService.requestPasswordReset(req.body.email);
    res.json({
      success: true,
      data: result,
      message: 'If that email is registered, a reset link has been sent.',
    });
  },

  async resetPassword(req: Request, res: Response) {
    const body = req.body as ResetPasswordInput;
    await authService.resetPassword(body.token, body.password);
    res.json({ success: true, message: 'Password updated. Please sign in.' });
  },

  async verifyEmail(req: Request, res: Response) {
    await authService.verifyEmail(req.body);
    res.json({ success: true, message: 'Email verified' });
  },

  async resendVerification(req: Request, res: Response) {
    const result = await authService.resendVerification(req.body.email);
    res.json({
      success: true,
      data: result,
      message: 'If that email needs verification, a new code has been sent.',
    });
  },

  async sessions(req: Request, res: Response) {
    const sessions = await authService.listSessions(authId(req));
    res.json({ success: true, data: { items: sessions } });
  },

  async revokeSession(req: Request, res: Response) {
    await authService.revokeSession(authId(req), req.params.id);
    res.json({ success: true, data: { revoked: true } });
  },
};

