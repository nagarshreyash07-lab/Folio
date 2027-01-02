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
  // Both checkouts call this when no coins are used.
  if (amountMinor === 0n) return;
  if (amountMinor < 0n) throw new Error('Coin amount must not be negative.');
  await postEntry(tx, { userId, category: 'REWARD', amountMinor: -amountMinor, reason: 'Coins used on a purchase', idempotencyKey: `redeem:${orderId}` });
}

const findEntry = (tx: Prisma.TransactionClient, idempotencyKey: string) => (tx as any).walletEntry.findUnique({ where: { idempotencyKey } });

/** True once the coins held by an order have been given back and not taken again. */
export async function coinsReleased(tx: Prisma.TransactionClient, orderId: string) {
  if (await findEntry(tx, `redeem-retake:${orderId}`)) return !!await findEntry(tx, `redeem-release-retake:${orderId}`);
  return !!await findEntry(tx, `redeem-release:${orderId}`);
}

/** Return held coins once when an order errors, expires or is fully refunded. */
export async function releaseCoins(tx: Prisma.TransactionClient, orderId: string) {
  const retake = await findEntry(tx, `redeem-retake:${orderId}`);
  const debit = retake ?? await findEntry(tx, `redeem:${orderId}`);
  if (!debit) return;
  const key = retake ? `redeem-release-retake:${orderId}` : `redeem-release:${orderId}`;
  const creditMinor = retake
    ? -BigInt(String(retake.amountMinor))
    : -BigInt(String(debit.amountMinor));
  await postEntry(tx, { userId: debit.userId, category: 'REWARD', amountMinor: creditMinor, reason: 'Coins returned', idempotencyKey: key });
}

/**
 * Call when payment is captured. If the order's coins were already returned (it expired), take them again.
 * False means they have since been spent, so the order must not be fulfilled at the discounted price.
 */
export async function holdCoins(tx: Prisma.TransactionClient, orderId: string): Promise<boolean> {
  const debit = await findEntry(tx, `redeem:${orderId}`);
  if (!debit || !await findEntry(tx, `redeem-release:${orderId}`) || await findEntry(tx, `redeem-retake:${orderId}`)) return true;
  try {
    await postEntry(tx, { userId: debit.userId, category: 'REWARD', amountMinor: BigInt(String(debit.amountMinor)), reason: 'Coins used on a purchase', idempotencyKey: `redeem-retake:${orderId}` });
    return true;
  } catch (error) {
    if ((error as Error).message === 'Insufficient coins.') return false;
    throw error;
  }
}
