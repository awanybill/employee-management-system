import nodemailer from 'nodemailer';
import type { Env } from '../config/env.js';
import type { Mailer, MailMessage } from '../types/deps.js';

export function createSmtpMailer(env: Env): Mailer {
  const transport = env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE === 'true',
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      })
    : null;

  return {
    async send(message: MailMessage): Promise<void> {
      if (!transport) {
        throw new Error('SMTP is not configured. Set SMTP_HOST before sending mail.');
      }
      await transport.sendMail({
        from: env.SMTP_FROM,
        to: message.to,
        subject: message.subject,
        text: message.text,
      });
    },
  };
}
