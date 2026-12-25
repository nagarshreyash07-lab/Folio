import type { Prisma } from '@prisma/client';
import { postEntry } from './wallet-ledger';

/** At least ₹1 is always left for the payment provider. */
export function redeemableMinor(priceMinor: bigint, balanceMinor: bigint, requestedMinor: bigint) {
  const cap = priceMinor - 100n;
  let use = requestedMinor < balanceMinor ? requestedMinor : balanceMinor;
  if (cap < use) use = cap;
  return use > 0n ? use : 0n;
}

/** Debit when the order is created, in the same transaction. Overdraw throws. */
export async function reserveCoins(tx: Prisma.TransactionClient, userId: string, orderId: string, amountMinor: bigint) {
  if (amountMinor <= 0n) throw new Error('Coin amount must be positive.');
  await postEntry(tx, { userId, category: 'REWARD', amountMinor: -amountMinor, reason: 'Coins used on a purchase', idempotencyKey: `redeem:${orderId}` });
}

/** Return coins once when an order fails, expires or is fully refunded. */
export async function releaseCoins(tx: Prisma.TransactionClient, orderId: string) {
  const entry = await (tx as any).walletEntry.findUnique({ where: { idempotencyKey: `redeem:${orderId}` } });
  if (entry) {
    const amountValue: unknown = entry.amountMinor;
    const amountMinor: bigint = typeof amountValue === 'bigint'
      ? amountValue
      : BigInt(String(amountValue ?? 0));
    await postEntry(tx, { userId: entry.userId, category: 'REWARD', amountMinor: -amountMinor, reason: 'Coins returned', idempotencyKey: `redeem-release:${orderId}` });
  }
}
