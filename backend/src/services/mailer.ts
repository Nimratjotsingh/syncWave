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

function fromAddress(): string {
  return env.RESEND_FROM_EMAIL || env.MAIL_FROM;
}

/** Sends through the Resend HTTP API (no SMTP needed). */
async function sendWithResend(options: MailOptions): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress(),
        to: [options.to],
        subject: options.subject,
        text: options.text,
        ...(options.html ? { html: options.html } : {}),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Resend ${res.status}: ${detail.slice(0, 300)}`);
    }
    logger.info({ to: options.to, subject: options.subject }, 'mail sent (resend)');
  } finally {
    clearTimeout(timer);
  }
}

export async function sendMail(options: MailOptions): Promise<void> {
  try {
    if (env.MAIL_DRIVER === 'resend' && env.RESEND_API_KEY) {
      await sendWithResend(options);
      return;
    }
    if (env.MAIL_DRIVER === 'smtp' && env.SMTP_URL) {
      await getTransporter().sendMail({ from: fromAddress(), ...options });
      logger.info({ to: options.to, subject: options.subject }, 'mail sent (smtp)');
      return;
    }
    if (env.MAIL_DRIVER !== 'console') {
      logger.warn({ driver: env.MAIL_DRIVER }, 'Mail driver not configured; using console driver');
    }
    // Development: print the actionable link without any credentials.
    logger.info({ to: options.to, subject: options.subject, body: options.text }, 'mail (console driver)');
  } catch (err) {
    // A mail outage must not fail registration; the user can request a new link.
    logger.error({ err: (err as Error).message }, 'Failed to send mail');
  }
}

const layout = (heading: string, body: string, cta?: { label: string; url: string }, code?: string) => `
<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:#f6f7fb;padding:32px">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:20px;padding:32px;border:1px solid #e8eaf0">
    <h1 style="font-size:20px;margin:0 0 16px;color:#111">${heading}</h1>
    <p style="font-size:15px;line-height:1.6;color:#444;margin:0 0 24px">${body}</p>
    ${
      code
        ? `<div style="font-size:32px;font-weight:700;letter-spacing:10px;color:#111;background:#f2f3f7;border-radius:12px;padding:16px;text-align:center;margin:0 0 24px">${code}</div>`
        : ''
    }
    ${
      cta
        ? `<a href="${cta.url}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">${cta.label}</a>
           <p style="font-size:12px;color:#888;margin:20px 0 0;word-break:break-all">${cta.url}</p>`
        : ''
    }
    <p style="font-size:12px;color:#9aa0aa;margin:24px 0 0">SyncWave — watch and listen together.</p>
  </div>
</div>`;

export async function sendVerificationEmail(email: string, code: string): Promise<void> {
  await sendMail({
    to: email,
    subject: 'Your SyncWave verification code',
    text: `Welcome to SyncWave. Your verification code is ${code}. It expires in 10 minutes.`,
    html: layout(
      'Verify your email',
      'Enter this code in SyncWave to confirm your address. It expires in 10 minutes.',
      undefined,
      code,
    ),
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
