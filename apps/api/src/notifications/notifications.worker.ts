import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function deliver(id: string) {
  const row = await (prisma as any).notification.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
  if (!row || row.emailStatus !== 'PROCESSING') return;
  const preference = await (prisma as any).notificationPreference.findUnique({ where: { userId: row.userId }, select: { emailEnabled: true } });
  if (preference?.emailEnabled === false) { await (prisma as any).notification.update({ where: { id }, data: { emailStatus: 'NOT_REQUESTED', emailLockedAt: null, emailNextAttemptAt: null } }); return; }
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) throw new Error('RESEND_API_KEY and RESEND_FROM_EMAIL must be configured for email delivery.');
  const webUrl = (process.env.WEB_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const href = row.href ? `\n\nOpen FOLIO: ${webUrl}${row.href.startsWith('/') ? row.href : `/${row.href}`}` : '';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [row.user.email], subject: row.title, text: `${row.message}${href}` }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`);
  await (prisma as any).notification.update({ where: { id }, data: { emailStatus: 'SENT', emailSentAt: new Date(), emailLockedAt: null, emailLastError: null } });
}

async function runOnce() {
  const claimed = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH picked AS (
      SELECT "id" FROM "Notification"
      WHERE ("emailStatus" = 'PENDING' AND ("emailNextAttemptAt" IS NULL OR "emailNextAttemptAt" <= NOW()))
         OR ("emailStatus" = 'PROCESSING' AND "emailLockedAt" < NOW() - INTERVAL '5 minutes')
      ORDER BY "createdAt" ASC FOR UPDATE SKIP LOCKED LIMIT 20
    )
    UPDATE "Notification" n SET "emailStatus" = 'PROCESSING', "emailLockedAt" = NOW(), "emailAttempts" = n."emailAttempts" + 1, "updatedAt" = NOW()
    FROM picked WHERE n."id" = picked."id" RETURNING n."id"
  `;
  for (const item of claimed) {
    try { await deliver(item.id); }
    catch (error) {
      const current = await (prisma as any).notification.findUnique({ where: { id: item.id }, select: { emailAttempts: true } });
      const attempts = current?.emailAttempts ?? 1;
      const terminal = attempts >= 8;
      const delayMs = Math.min(6 * 60 * 60 * 1000, 30_000 * (2 ** Math.min(attempts - 1, 10)));
      await (prisma as any).notification.update({ where: { id: item.id }, data: { emailStatus: terminal ? 'FAILED' : 'PENDING', emailLockedAt: null, emailNextAttemptAt: terminal ? null : new Date(Date.now() + delayMs), emailLastError: error instanceof Error ? error.message.slice(0, 1000) : 'Unknown email delivery error.' } });
    }
  }
  return claimed.length;
}

async function main() {
  process.on('SIGINT', async () => { await prisma.$disconnect(); process.exit(0); });
  process.on('SIGTERM', async () => { await prisma.$disconnect(); process.exit(0); });
  while (true) { await runOnce(); await sleep(2000); }
}
main().catch(async (error) => { process.stderr.write(`Notification worker stopped: ${error instanceof Error ? error.message : 'unknown error'}\n`); await prisma.$disconnect(); process.exit(1); });
