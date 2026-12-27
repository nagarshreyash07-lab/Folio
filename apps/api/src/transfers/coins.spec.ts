import { reverseReward, rewardMinor } from './buyer-reward';
import { holdCoins, redeemableMinor, releaseCoins, reserveCoins } from './coin-redemption';
import { allocate } from './resale-policy';
import { postEntry } from './wallet-ledger';

const policy = { enabled: true, fixedPriceMinor: null, minPriceMinor: 100n, maxPriceMinor: 100_000n, authorRoyaltyBps: 3000, maxResales: null };
const rules = { platformFeeBps: 1000, buyerRewardBps: 1000, maxAuthorRoyaltyBps: 4000 };

function fakeTx() {
  const rows: any[] = [];
  return { rows, tx: {
    $executeRaw: async () => 1,
    walletEntry: {
      findUnique: async ({ where }: any) => rows.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null,
      aggregate: async ({ where }: any) => ({ _sum: { amountMinor: rows.filter((r) => r.userId === where.userId && r.category === where.category).reduce((a, r) => a + r.amountMinor, 0n) } }),
      create: async ({ data }: any) => { rows.push(data); return data; },
      findMany: async ({ where }: any) => rows.filter((r) => r.idempotencyKey.startsWith(where.idempotencyKey.startsWith)),
    },
  } as any };
}
const entry = { userId: 'u1', category: 'REWARD' as const, amountMinor: 500n, reason: 'test', idempotencyKey: 'k1' };

describe('resale policy and coins', () => {
  it('splits a ₹500 sale as configured', () => {
    expect(allocate(50_000n, 0, policy, rules)).toEqual({ authorMinor: 15_000n, platformMinor: 5_000n, buyerRewardMinor: 5_000n, sellerMinor: 25_000n });
  });
  it('rejects a disabled policy', () => {
    expect(() => allocate(50_000n, 0, { ...policy, enabled: false }, rules)).toThrow('disabled');
  });
  it('never rewards more than the platform fee', () => {
    expect(rewardMinor(50_000n, 2_000n, '1000')).toBe(2_000n);
    expect(rewardMinor(50_000n, 2_000n, '')).toBe(0n);
  });
  it('leaves at least ₹1 to pay', () => {
    expect(redeemableMinor(1_000n, 5_000n, 5_000n)).toBe(900n);
  });
  it('credits once per key', async () => {
    const { tx, rows } = fakeTx();
    await postEntry(tx, entry);
    await postEntry(tx, entry);
    expect(rows).toHaveLength(1);
  });
  it('blocks overspending', async () => {
    const { tx } = fakeTx();
    await postEntry(tx, entry);
    await expect(postEntry(tx, { ...entry, amountMinor: -600n, idempotencyKey: 'k2' })).rejects.toThrow('Insufficient');
  });
  it('returns coins once, and takes them again if an expired order is paid', async () => {
    const { tx, rows } = fakeTx();
    const balance = () => rows.reduce((sum, row) => sum + row.amountMinor, 0n);
    await postEntry(tx, entry);
    await reserveCoins(tx, 'u1', 'o1', 500n);
    await releaseCoins(tx, 'o1');
    await releaseCoins(tx, 'o1');
    expect(balance()).toBe(500n);
    expect(await holdCoins(tx, 'o1')).toBe(true);
    expect(balance()).toBe(0n);
    await releaseCoins(tx, 'o1');
    expect(balance()).toBe(500n);
  });
  it('refuses the discount when expired coins were spent elsewhere', async () => {
    const { tx } = fakeTx();
    await postEntry(tx, entry);
    await reserveCoins(tx, 'u1', 'o1', 500n);
    await releaseCoins(tx, 'o1');
    await reserveCoins(tx, 'u1', 'o2', 500n);
    expect(await holdCoins(tx, 'o1')).toBe(false);
  });
  it('takes seller coins back in proportion to partial refunds, once', async () => {
    const { tx, rows } = fakeTx();
    const balance = () => rows.reduce((sum, row) => sum + row.amountMinor, 0n);
    await postEntry(tx, { ...entry, amountMinor: 400n, idempotencyKey: 'seller:o1' });
    await reverseReward(tx, 'o1', 'seller', 250n, 1000n);
    await reverseReward(tx, 'o1', 'seller', 250n, 1000n);
    expect(balance()).toBe(300n);
    await reverseReward(tx, 'o1', 'seller', 1000n, 1000n);
    expect(balance()).toBe(0n);
  });
  it('reports coins that were already spent', async () => {
    const { tx } = fakeTx();
    await postEntry(tx, { ...entry, amountMinor: 400n, idempotencyKey: 'reward:o1' });
    await reserveCoins(tx, 'u1', 'o2', 300n);
    expect(await reverseReward(tx, 'o1', 'reward', 1000n, 1000n)).toBe(300n);
  });
});

describe('checkout without coins', () => {
  it('reserves nothing and does not throw', async () => {
    const findUnique = jest.fn(); const create = jest.fn();
    await expect(reserveCoins({ walletEntry: { findUnique, create } } as any, 'u1', 'o0', 0n)).resolves.toBeUndefined();
    expect(create).not.toHaveBeenCalled();
  });
  it('still refuses a negative amount', async () => {
    await expect(reserveCoins({} as any, 'u1', 'o0', -1n)).rejects.toThrow('negative');
  });
});
