import { randomUUID } from 'node:crypto';
import { dbDescribe, makeUser, resetDb, testClient } from '../testing/db';
import { postEntry } from '../transfers/wallet-ledger';
import { WithdrawalsService } from './withdrawals.service';

dbDescribe('coin withdrawals against the real schema', () => {
  const db = testClient();
  const service = new WithdrawalsService(db as any);
  let admin: { id: string };
  beforeAll(async () => { await resetDb(db); admin = await makeUser(db, 'admin'); });
  afterAll(() => db.$disconnect());

  const credit = (userId: string, kind: string, amountMinor: bigint) =>
    db.$transaction((tx) => postEntry(tx, { userId, category: 'REWARD', amountMinor, reason: 'seed', idempotencyKey: `${kind}:${randomUUID()}` }));
  const open = (seller = true, reward = false) => service.saveSettings(admin.id, { withdrawSellerCoins: seller, withdrawBuyerRewardCoins: reward }, 'owner decision');
  const ask = (userId: string, amountMinor = '100000', idempotencyKey = randomUUID()) => service.request(userId, { amountMinor, upiId: 'name@bank', idempotencyKey });
  const balance = async (userId: string) => (await service.available(userId)).balanceMinor;
  const funded = async (amount = 150_000n) => { const u = await makeUser(db, 'seller'); await credit(u.id, 'seller', amount); return u; };

  it('is closed until a coin source is switched on', async () => {
    const user = await funded();
    await expect(service.available(user.id)).resolves.toMatchObject({ open: false, withdrawableMinor: 0n });
    await expect(ask(user.id)).rejects.toThrow('not open');
  });

  it('counts only enabled sources and enforces the minimum', async () => {
    await open();
    const user = await funded(120_000n);
    await credit(user.id, 'reward', 500_000n);
    await expect(service.available(user.id)).resolves.toMatchObject({ withdrawableMinor: 120_000n });
    await expect(ask(user.id, '99999')).rejects.toThrow('minimum');
    await expect(ask(user.id, '120001')).rejects.toThrow('more than');
  });

  it('debits once per request key and allows one open withdrawal', async () => {
    await open();
    const user = await funded(400_000n);
    const key = randomUUID();
    const first = await ask(user.id, '100000', key);
    await expect(ask(user.id, '100000', key)).resolves.toMatchObject({ id: first.id });
    await expect(ask(user.id)).rejects.toThrow('in progress');
    await expect(balance(user.id)).resolves.toBe(300_000n);
  });

  it('cannot be overdrawn by two requests at once', async () => {
    await open();
    const user = await funded(100_000n);
    const results = await Promise.allSettled([ask(user.id), ask(user.id)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await expect(balance(user.id)).resolves.toBe(0n);
  });

  it('records a payment only after approval, and returns coins if it fails', async () => {
    await open();
    const user = await funded();
    const w = await ask(user.id);
    await expect(service.markPaid(admin.id, w.id, 'UTR12345')).rejects.toThrow('cannot be changed');
    await expect(service.approve(user.id, w.id)).rejects.toThrow('your own account');
    await service.approve(admin.id, w.id);
    await expect(service.cancel(user.id, w.id)).rejects.toThrow('cannot be changed');
    await service.markPaid(admin.id, w.id, 'UTR12345');
    await service.markFailed(admin.id, w.id, 'Bank returned the transfer');
    await expect(service.markFailed(admin.id, w.id, 'again please')).rejects.toThrow('cannot be changed');
    await expect(balance(user.id)).resolves.toBe(150_000n);
    await expect(db.auditLog.count({ where: { resourceId: w.id } })).resolves.toBe(4);
  });

  it('returns coins on rejection or cancellation and refuses a reused bank reference', async () => {
    await open();
    const [a, b] = [await funded(), await funded()];
    const first = await ask(a.id);
    await service.cancel(a.id, first.id);
    await expect(balance(a.id)).resolves.toBe(150_000n);
    const second = await ask(a.id);
    await service.reject(admin.id, second.id, 'Wrong UPI ID');
    await expect(balance(a.id)).resolves.toBe(150_000n);
    const [x, y] = [await ask(a.id), await ask(b.id)];
    for (const w of [x, y]) await service.approve(admin.id, w.id);
    await service.markPaid(admin.id, x.id, 'UTR-SAME');
    await expect(service.markPaid(admin.id, y.id, 'UTR-SAME')).rejects.toThrow('already recorded');
  });

  it('hides another user\'s withdrawal and masks the UPI ID for its owner', async () => {
    await open();
    const [a, b] = [await funded(), await funded()];
    const w = await ask(a.id);
    expect(w.upiId).toBe('na•••@bank');
    await expect(service.cancel(b.id, w.id)).rejects.toThrow('not found');
  });
});
