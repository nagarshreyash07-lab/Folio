import { reverseGiftOrder } from './gift-reversal';

function fakeTx(royaltyStatus: string, entitlementStatus = 'ACTIVE') {
  const writes: string[] = [];
  const wallet: any[] = [{ userId: 'sender', category: 'REWARD', amountMinor: -500n, idempotencyKey: 'redeem:o1' }];
  const write = (name: string) => async () => { writes.push(name); return {}; };
  const tx = {
    $executeRaw: async () => 1,
    commerceOrder: {
      findUnique: async () => ({ id: 'o1', orderNumber: 'FOL-G1', status: 'PAID', userId: 'sender', items: [{ publicationId: 'p1', titleSnapshot: 'Book', royalty: { id: 'r1', status: royaltyStatus, grossMinor: 500n } }] }),
      update: write('order'),
    },
    entitlement: { findFirst: async () => ({ id: 'e1', userId: 'friend', status: entitlementStatus }), update: write('entitlement') },
    entitlementHistory: { create: write('history') },
    transferListing: { findFirst: async () => null, updateMany: write('listings') },
    readingSession: { updateMany: write('sessions') },
    royalty: { update: write('royalty') },
    notification: { create: write('notify') },
    walletEntry: {
      findUnique: async ({ where }: any) => wallet.find((row) => row.idempotencyKey === where.idempotencyKey) ?? null,
      aggregate: async () => ({ _sum: { amountMinor: wallet.reduce((sum, row) => sum + row.amountMinor, 0n) } }),
      create: async ({ data }: any) => { wallet.push(data); return data; },
    },
  } as any;
  return { tx, writes, wallet };
}

describe('gift reversal', () => {
  it('returns the coins and removes access', async () => {
    const { tx, writes, wallet } = fakeTx('ACCRUED');
    await reverseGiftOrder(tx, 'o1', 'sent by mistake', 'admin');
    expect(wallet).toHaveLength(2);
    expect(wallet[1].amountMinor).toBe(500n);
    expect(writes.includes('entitlement')).toBe(true);
  });
  it('writes nothing once the author has been paid', async () => {
    const { tx, writes, wallet } = fakeTx('PAID');
    await expect(reverseGiftOrder(tx, 'o1', 'late', 'admin')).rejects.toThrow('paid');
    expect(writes).toHaveLength(0);
    expect(wallet).toHaveLength(1);
  });
  it('writes nothing if the copy was resold', async () => {
    const { tx, writes } = fakeTx('ACCRUED', 'TRANSFERRED');
    await expect(reverseGiftOrder(tx, 'o1', 'late', 'admin')).rejects.toThrow('no longer holds');
    expect(writes).toHaveLength(0);
  });
});
