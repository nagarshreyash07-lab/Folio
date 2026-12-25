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

export async function reverseReward(tx: Prisma.TransactionClient, orderId: string) {
  const entry = await (tx as any).walletEntry.findUnique({ where: { idempotencyKey: `reward:${orderId}` } });
  if (!entry) return;
  // If some of the reward was already spent, take back only what is left so the refund can complete.
  const sum = await (tx as any).walletEntry.aggregate({ where: { userId: entry.userId, category: 'REWARD' }, _sum: { amountMinor: true } });
  const leftValue = sum._sum.amountMinor;
  const left = typeof leftValue === 'bigint' ? leftValue : BigInt(String(leftValue ?? 0));
  const entryAmountValue: unknown = entry.amountMinor;
  const entryAmount = typeof entryAmountValue === 'bigint'
    ? entryAmountValue
    : BigInt(String(entryAmountValue ?? 0));
  const take: bigint = left < entryAmount ? left : entryAmount;
  if (take > 0n) await postEntry(tx, { userId: entry.userId, category: 'REWARD', amountMinor: -take, reason: 'Reward reversed after refund', idempotencyKey: `reward-reversal:${orderId}` });
}
