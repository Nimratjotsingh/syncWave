import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport(env.SMTP_URL);
  }
  return transporter;
}

export interface MailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function sendMail(options: MailOptions): Promise<void> {
  if (env.MAIL_DRIVER === 'console' || !env.SMTP_URL) {
    // Development: print the actionable link without any credentials.
    logger.info({ to: options.to, subject: options.subject, body: options.text }, 'mail (console driver)');
    return;
  }
  try {
    await getTransporter().sendMail({ from: env.MAIL_FROM, ...options });
  } catch (err) {
    // A mail outage must not fail registration; the user can request a new link.
    logger.error({ err: (err as Error).message }, 'Failed to send mail');
  }
}

const layout = (heading: string, body: string, cta?: { label: string; url: string }) => `
<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:#f6f7fb;padding:32px">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:20px;padding:32px;border:1px solid #e8eaf0">
    <h1 style="font-size:20px;margin:0 0 16px;color:#111">${heading}</h1>
    <p style="font-size:15px;line-height:1.6;color:#444;margin:0 0 24px">${body}</p>
    ${
      cta
        ? `<a href="${cta.url}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">${cta.label}</a>
           <p style="font-size:12px;color:#888;margin:20px 0 0;word-break:break-all">${cta.url}</p>`
        : ''
    }
    <p style="font-size:12px;color:#9aa0aa;margin:24px 0 0">SyncWave — watch and listen together.</p>
  </div>
</div>`;

export async function sendVerificationEmail(email: string, token: string): Promise<void> {
  const url = `${env.PUBLIC_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: 'Verify your SyncWave email',
    text: `Welcome to SyncWave. Verify your email: ${url}\n\nThis link expires in 24 hours.`,
    html: layout('Verify your email', 'Confirm your address to unlock rooms, friends and chat.', {
      label: 'Verify email',
      url,
    }),
  });
}

export async function sendPasswordResetEmail(email: string, token: string): Promise<void> {
  const url = `${env.PUBLIC_URL.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: 'Reset your SyncWave password',
    text: `Reset your password: ${url}\n\nThis link expires in 1 hour. If you did not request it, ignore this email.`,
    html: layout('Reset your password', 'Use the button below within one hour to choose a new password.', {
      label: 'Reset password',
      url,
    }),
  });
}
