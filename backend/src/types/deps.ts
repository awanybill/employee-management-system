import type { Env } from '../config/env.js';

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export type AppDeps = {
  env: Env;
  mailer: Mailer;
  now: () => Date;
};

export type RequestMeta = {
  ip: string | null;
  userAgent: string | null;
  client: 'web' | 'mobile';
};

export type AuthContext = {
  userId: number;
  employeeId: number;
  email: string;
  role: 'administrator' | 'hr_manager' | 'employee';
  permissions: Set<string>;
  tokenVersion: number;
  mustChangePassword: boolean;
  employmentStatus: string;
  firstName: string;
  lastName: string;
};

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
