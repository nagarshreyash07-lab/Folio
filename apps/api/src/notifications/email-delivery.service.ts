import { Injectable, Logger } from '@nestjs/common';

/**
 * Small provider adapter for transactional email.
 * Resend is called over Node's built-in fetch so the API does not need an SDK.
 * A missing provider configuration is never silently treated as successful delivery.
 */
@Injectable()
export class EmailDeliveryService {
  private readonly logger = new Logger(EmailDeliveryService.name);

  async send(to: string, subject: string, text: string): Promise<boolean> {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;

    if (!apiKey || !from) {
      if (process.env.NODE_ENV !== 'production') {
        this.logger.warn(`Email provider is not configured; development message for ${to}: ${subject}\n${text}`);
      } else {
        this.logger.error('Transactional email is not configured. Configure RESEND_API_KEY and RESEND_FROM_EMAIL.');
      }
      return false;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        this.logger.error(`Transactional email provider returned HTTP ${response.status}.`);
        return false;
      }
      return true;
    } catch (error) {
      this.logger.error(`Transactional email delivery failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      return false;
    }
  }

  async sendVerification(to: string, token: string): Promise<boolean> {
    const webUrl = (process.env.WEB_URL ?? 'http://localhost:3000').replace(/\/$/, '');
    const link = `${webUrl}/verify-email?token=${encodeURIComponent(token)}`;
    if (process.env.NODE_ENV !== 'production' && (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL)) {
      this.logger.warn(`[FOLIO DEV EMAIL VERIFICATION] ${to}: ${token}`);
      return true;
    }
    return this.send(to, 'Verify your FOLIO email address', `Verify your email address by opening this link:\n\n${link}\n\nThis link expires in 24 hours. If you did not create this account, ignore this message.`);
  }

  async sendPasswordReset(to: string, token: string): Promise<boolean> {
    const webUrl = (process.env.WEB_URL ?? 'http://localhost:3000').replace(/\/$/, '');
    const link = `${webUrl}/reset-password?token=${encodeURIComponent(token)}`;
    if (process.env.NODE_ENV !== 'production' && (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL)) {
      this.logger.warn(`[FOLIO DEV PASSWORD RESET] ${to}: ${token}`);
      return true;
    }
    return this.send(to, 'Reset your FOLIO password', `A password reset was requested for your FOLIO account.\n\nReset your password using this link:\n${link}\n\nThis link expires in 30 minutes. If you did not request this, ignore this message. Your existing password will remain unchanged.`);
  }
}
