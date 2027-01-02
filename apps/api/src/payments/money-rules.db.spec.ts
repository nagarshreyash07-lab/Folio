import { randomUUID } from 'node:crypto';
import { capture, dbDescribe, fakeRazorpay, makeBook, makeUser, resetDb, testClient } from '../testing/db';
import { PaymentsService } from './payments.service';
import { postEntry } from '../transfers/wallet-ledger';

dbDescribe('money rules against the real schema', () => {
  const db = testClient();
  const razorpay = fakeRazorpay();
  const payments = new PaymentsService(db as any, razorpay as any);
  beforeAll(() => resetDb(db));
  afterAll(() => db.$disconnect());

  const setup = async () => {
    const [author, buyer] = [await makeUser(db, 'author'), await makeUser(db, 'buyer')];
    return { author, buyer, book: await makeBook(db, author.id) };
  };
  const buy = (userId: string, publicationId: string, idempotencyKey: string = randomUUID(), coinMinor?: string) =>
    payments.createCheckout(userId, { publicationId, idempotencyKey, coinMinor }) as Promise<any>;
  const balance = async (userId: string) => (await db.walletEntry.aggregate({ where: { userId }, _sum: { amountMinor: true } }))._sum.amountMinor ?? 0n;

  it('gives the author 90% of a new sale', async () => {
    const { buyer, book } = await setup();
    const order = await buy(buyer.id, book.id);
    await capture(payments, razorpay, buyer.id, order);
    await expect(db.royalty.findFirstOrThrow({ where: { orderItem: { orderId: order.orderId } } })).resolves.toMatchObject({ netMinor: 9000n, platformCommissionMinor: 1000n });
  });

  it('opens a new order after a price change, even with the same key, and reuses it on retry', async () => {
    const { buyer, book } = await setup();
    const key = randomUUID();
    const first = await buy(buyer.id, book.id, key);
    expect((await buy(buyer.id, book.id, key)).orderId).toBe(first.orderId);
    await db.publication.update({ where: { id: book.id }, data: { priceMinor: 20_000n } });
    const second = await buy(buyer.id, book.id, key);
    expect(second).toMatchObject({ amountMinor: '20000' });
    expect(second.orderId).not.toBe(first.orderId);
    expect((await buy(buyer.id, book.id, key)).orderId).toBe(second.orderId);
    expect((await buy(buyer.id, book.id)).orderId).toBe(second.orderId);
  });

  it('still settles a late payment on the old order, and flags a second payment without a second royalty', async () => {
    const { buyer, book } = await setup();
    const old = await buy(buyer.id, book.id);
    await db.publication.update({ where: { id: book.id }, data: { priceMinor: 20_000n } });
    const fresh = await buy(buyer.id, book.id);
    await expect(capture(payments, razorpay, buyer.id, old)).resolves.toMatchObject({ accessGranted: true });
    await expect(capture(payments, razorpay, buyer.id, fresh)).resolves.toMatchObject({ accessGranted: false });
    await expect(db.royalty.count({ where: { orderItem: { publicationId: book.id } } })).resolves.toBe(1);
    expect((await db.commerceOrder.findUniqueOrThrow({ where: { id: fresh.orderId } })).failureReason).toMatch(/already bought/);
    await expect(db.entitlement.findFirstOrThrow({ where: { userId: buyer.id } })).resolves.toMatchObject({ sourceOrderId: old.orderId, status: 'ACTIVE' });
  });

  it('moves held coins to the new order and takes them again for a late payment only if still there', async () => {
    const { buyer, book } = await setup();
    await db.$transaction((tx) => postEntry(tx, { userId: buyer.id, category: 'REWARD', amountMinor: 500n, reason: 'seed', idempotencyKey: `seed:${buyer.id}` }));
    const old = await buy(buyer.id, book.id, randomUUID(), '500');
    await db.publication.update({ where: { id: book.id }, data: { priceMinor: 20_000n } });
    const fresh = await buy(buyer.id, book.id, randomUUID(), '500');
    expect(fresh.amountMinor).toBe('19500');
    await expect(balance(buyer.id)).resolves.toBe(0n);
    await expect(capture(payments, razorpay, buyer.id, old)).resolves.toMatchObject({ accessGranted: false });
  });

  it('totals every royalty, not only the latest 200', async () => {
    const { author, buyer, book } = await setup();
    const version = (await db.publication.findUniqueOrThrow({ where: { id: book.id } }));
    for (let i = 0; i < 201; i++) {
      await db.commerceOrder.create({ data: { orderNumber: `T-${i}-${randomUUID().slice(0, 8)}`, userId: buyer.id, status: 'PAID', idempotencyKey: randomUUID(), currency: 'INR', subtotalMinor: 100n, platformCommissionMinor: 10n, authorEarningsMinor: 90n,
        items: { create: { publicationId: book.id, publicationVersionId: version.publishedVersionId!, licenceId: version.publishedLicenceId!, authorUserId: author.id, titleSnapshot: 't', unitPriceMinor: 100n, platformCommissionBps: 1000, commissionMinor: 10n, authorEarningsMinor: 90n, currency: 'INR',
          royalty: { create: { authorUserId: author.id, grossMinor: 100n, platformCommissionMinor: 10n, netMinor: 90n, currency: 'INR' } } } } } });
    }
    const earnings = await payments.getAuthorEarnings(author.id);
    expect(earnings.totals.ACCRUED).toBe(String(201 * 90));
    expect(earnings.royalties).toHaveLength(200);
  });

  it('stops administrators deciding on their own money', async () => {
    const { author, buyer, book } = await setup();
    const order = await buy(buyer.id, book.id);
    await capture(payments, razorpay, buyer.id, order);
    const royalty = await db.royalty.findFirstOrThrow({ where: { orderItem: { orderId: order.orderId } } });
    await expect(payments.markRoyaltyPayable(author.id, royalty.id, 'reviewed')).rejects.toThrow('your own account');
    for (const actor of [buyer, author]) await expect(payments.createRefund(actor.id, order.orderId, { amountMinor: '100', reason: 'test refund', idempotencyKey: randomUUID() } as any)).rejects.toThrow('your own account');
    const admin = await makeUser(db, 'admin');
    await payments.markRoyaltyPayable(admin.id, royalty.id, 'reviewed');
    await expect(payments.createPayout(author.id, { royaltyIds: [royalty.id] } as any)).rejects.toThrow('your own account');
  });
});
