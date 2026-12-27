import type { Prisma } from '@prisma/client';
import { postEntry } from './wallet-ledger';

/** Coins are paid out of the platform fee, so seller and author amounts are unaffected. Unset means off. */
export function rewardMinor(priceMinor: bigint, feeMinor: bigint, rate = process.env.FOLIO_RESALE_BUYER_REWARD_BPS) {
  if (!rate || !/^\d{1,4}$/.test(rate)) return 0n;
  const reward = (priceMinor * BigInt(rate)) / 10_000n;
  return reward < feeMinor ? reward : feeMinor;
}

export async function creditReward(tx: Prisma.TransactionClient, userId: string, orderId: string, amountMinor: bigint) {
  if (amountMinor > 0n) await postEntry(tx, { userId, category: 'REWARD', amountMinor, reason: 'Resale purchase reward', idempotencyKey: `reward:${orderId}` });
}

/**
 * Claws back seller or buyer coins in proportion to the cash refunded so far.
 * Safe to repeat: only the difference from what was already taken is debited.
 * Spent coins cannot be recovered; the shortfall is returned so finance can see it.
 */
export async function reverseReward(tx: Prisma.TransactionClient, orderId: string, source: 'reward' | 'seller' = 'reward', refundedMinor = 1n, capturedMinor = 1n): Promise<bigint> {
  const db = tx as any;
  const entry = await db.walletEntry.findUnique({ where: { idempotencyKey: `${source}:${orderId}` } });
  if (!entry || capturedMinor <= 0n) return 0n;
  const target = (BigInt(String(entry.amountMinor)) * refundedMinor) / capturedMinor;
  const prior = await db.walletEntry.findMany({ where: { idempotencyKey: { startsWith: `${source}-reversal:${orderId}` } } });
  const taken = prior.reduce((sum: bigint, row: { amountMinor: unknown }) => sum - BigInt(String(row.amountMinor)), 0n);
  const due = target - taken;
  if (due <= 0n) return 0n;
  const sum = await db.walletEntry.aggregate({ where: { userId: entry.userId, category: 'REWARD' }, _sum: { amountMinor: true } });
  const left = BigInt(String(sum._sum.amountMinor ?? 0));
  const take = left < due ? (left > 0n ? left : 0n) : due;
  if (take > 0n) await postEntry(tx, { userId: entry.userId, category: 'REWARD', amountMinor: -take, reason: 'Reward reversed after refund', idempotencyKey: `${source}-reversal:${orderId}:${refundedMinor}` });
  return due - take;
}
