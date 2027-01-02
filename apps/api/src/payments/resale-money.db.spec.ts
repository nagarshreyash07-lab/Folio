import { capture, dbDescribe, fakeRazorpay, makeBook, makeUser, resetDb, testClient } from '../testing/db';
import { PaymentsService } from './payments.service';
import { TransfersService } from '../transfers/transfers.service';
import { randomUUID } from 'node:crypto';

dbDescribe('resale against the real schema', () => {
  const db = testClient();
  const razorpay = fakeRazorpay();
  const payments = new PaymentsService(db as any, razorpay as any);
  const transfers = new TransfersService(db as any);
  const env = { ...process.env };
  beforeAll(async () => { await resetDb(db); process.env.FOLIO_RESALE_ENABLED = 'true'; });
  afterAll(async () => { process.env = env; await db.$disconnect(); });

  it('splits 40/40/10/10, records the platform rate and moves ownership', async () => {
    const [author, seller, buyer] = [await makeUser(db, 'author'), await makeUser(db, 'seller'), await makeUser(db, 'buyer')];
    const book = await makeBook(db, author.id);
    await capture(payments, razorpay, seller.id, await payments.createCheckout(seller.id, { publicationId: book.id, idempotencyKey: randomUUID() }));
    const owned = await db.entitlement.findFirstOrThrow({ where: { userId: seller.id } });
    const listing = await transfers.createListing(seller.id, owned.id, '10001');
    const checkout = await payments.createResaleCheckout(buyer.id, listing.id, randomUUID());
    await expect(capture(payments, razorpay, buyer.id, checkout)).resolves.toMatchObject({ accessGranted: true });

    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: checkout.orderId } });
    expect(item).toMatchObject({ authorEarningsMinor: 4000n, sellerProceedsMinor: 4000n, buyerRewardMinor: 1000n, commissionMinor: 1001n, platformCommissionBps: 1000 });
    const coins = await db.walletEntry.findMany({ orderBy: { amountMinor: 'asc' } });
    expect(coins.map((c) => [c.userId, c.amountMinor])).toEqual([[buyer.id, 1000n], [seller.id, 4000n]]);
    expect((await db.entitlement.findUniqueOrThrow({ where: { id: owned.id } })).status).toBe('TRANSFERRED');
  });
});
