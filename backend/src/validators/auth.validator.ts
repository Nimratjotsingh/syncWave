import { z } from 'zod';

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const registerSchema = z.object({
  email: z.string().email().max(254).transform((v) => v.toLowerCase().trim()),
  password,
  username: z
    .string()
    .min(3)
    .max(24)
    .transform((v) => v.toLowerCase().trim())
    .refine((v) => /^[a-z0-9_.]+$/.test(v), 'Use letters, numbers, dots and underscores'),
  displayName: z.string().min(1).max(48).transform((v) => v.trim()),
});

export const loginSchema = z.object({
  email: z.string().email().max(254).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(72),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(500),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(20).max(500).optional(),
  allDevices: z.boolean().optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().max(254).transform((v) => v.toLowerCase().trim()),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(500),
  password,
});

export const verifyEmailSchema = z
  .object({
    // token stays accepted so older verification emails still work once.
    token: z.string().min(20).max(500).optional(),
    email: z.string().email().max(254).transform((v) => v.toLowerCase().trim()).optional(),
    code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code').optional(),
  })
  .refine((v) => Boolean(v.token) || (Boolean(v.email) && Boolean(v.code)), {
    message: 'Enter your email and the 6-digit code',
  });

export const resendVerificationSchema = z.object({
  email: z.string().email().max(254).transform((v) => v.toLowerCase().trim()),
});

export const googleAuthSchema = z.object({
  idToken: z.string().min(20).max(4096),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
