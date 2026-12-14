import type { Mailer, MailMessage } from '../src/types/deps.js';

export class RecordingMailer implements Mailer {
  messages: MailMessage[] = [];
  failuresLeft = 0;

  set failNext(value: boolean) {
    this.failuresLeft = value ? 1 : 0;
  }

  async send(message: MailMessage): Promise<void> {
    if (this.failuresLeft > 0) {
      this.failuresLeft -= 1;
      throw new Error('SMTP delivery failed');
    }
    this.messages.push(message);
  }
}

export function tokenFrom(message: MailMessage): string {
  const match = message.text.match(/token=([^\s]+)/);
  if (!match?.[1]) throw new Error('The test email did not contain a token.');
  return decodeURIComponent(match[1]);
}
