import type { Prisma } from '@prisma/client';

export const MIN_WITHDRAWAL_MINOR = 100_000n; // 1,000 coins

export type Entry = { userId: string; category: 'EARNING' | 'REWARD'; amountMinor: bigint; reason: string; idempotencyKey: string };

/** Appends one entry. Call inside a transaction. A repeated key is a no-op; debits cannot overdraw. */
export async function postEntry(tx: Prisma.TransactionClient, e: Entry) {
  const db = tx as any;
  // Serialises all writes for one wallet until commit.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${e.userId}))`;
  const prior = await db.walletEntry.findUnique({ where: { idempotencyKey: e.idempotencyKey } });
  if (prior) {
    if (prior.userId !== e.userId || prior.amountMinor !== e.amountMinor || prior.category !== e.category) throw new Error('Idempotency key reused.');
    return prior;
  }
  if (e.amountMinor === 0n) throw new Error('Amount cannot be zero.');
  if (e.amountMinor < 0n) {
    const sum = await db.walletEntry.aggregate({ where: { userId: e.userId, category: e.category }, _sum: { amountMinor: true } });
    if ((sum._sum.amountMinor ?? 0n) + e.amountMinor < 0n) throw new Error('Insufficient coins.');
  }
  return db.walletEntry.create({ data: e });
}
