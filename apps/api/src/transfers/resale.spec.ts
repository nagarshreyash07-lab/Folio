import { resaleConfig, settleResale, splitResale } from './resale';

// Minimal in-memory stand-in for the Prisma transaction client (equality filters only).
function fakeDb(seed: Record<string, any[]>) {
  let n = 0;
  const matches = (row: any, where: any): boolean => Object.entries(where).every(([k, v]) =>
    k === 'userId_publicationId' ? matches(row, v) : v === null ? (row[k] ?? null) === null : row[k] === v);
  const table = (name: string) => {
    const rows = (seed[name] ??= []);
    return {
      findUnique: async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null,
      findFirst: async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null,
      create: async ({ data }: any) => { const row = { id: `new${++n}`, ...data }; rows.push(row); return row; },
      update: async ({ where, data }: any) => Object.assign(rows.find((r) => matches(r, where)), data),
      updateMany: async ({ where, data }: any) => { const hit = rows.filter((r) => matches(r, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length }; },
    };
  };
  return new Proxy({ seed } as any, { get: (t, k: string) => (k === 'seed' ? t.seed : k === '$executeRaw' ? async () => 0 : table(k)) });
}

function world() {
  return fakeDb({
    user: [{ id: 'seller', status: 'ACTIVE' }, { id: 'buyer', status: 'ACTIVE' }],
    commerceOrder: [{ id: 'orig', status: 'PAID' }],
    entitlement: [{ id: 'e1', userId: 'seller', publicationId: 'p', status: 'ACTIVE', sourceOrderId: 'orig', expiresAt: null }],
    readingSession: [{ id: 's1', userId: 'seller', publicationId: 'p', revokedAt: null }],
    transferListing: [{ id: 'l', status: 'AWAITING_PAYMENT' }],
    transferRequest: [{ id: 'r', orderId: 'o', listingId: 'l', status: 'AWAITING_PAYMENT', buyerUserId: 'buyer', sellerUserId: 'seller', entitlementId: 'e1', publicationId: 'p', amountMinor: 10000n }],
    publication: [{
      id: 'p', status: 'PUBLISHED', priceMinor: 20000n, publishedVersionId: 'v', publishedLicenceId: 'lic', creator: { status: 'ACTIVE' },
      publishedVersion: { id: 'v', originalFile: { status: 'CLEAN' } },
      publishedLicence: { id: 'lic', status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: null, expiresAt: null, publicationVersionId: 'v',
        rights: ['ONLINE_READING', 'COMMERCIAL_DISTRIBUTION', 'RESALE'].map((rightType) => ({ rightType, allowed: true })) },
    }],
  });
}
const order = { id: 'o', userId: 'buyer', item: { id: 'i', publicationId: 'p', publicationVersionId: 'v', licenceId: 'lic', authorUserId: 'author', titleSnapshot: 'T', unitPriceMinor: 10000n, commissionMinor: 1000n, authorEarningsMinor: 1500n, sellerProceedsMinor: 7500n, currency: 'INR' } };
const owner = (db: any, userId: string) => db.seed.entitlement.find((e: any) => e.userId === userId);

describe('resale configuration and split', () => {
  it('is disabled unless explicitly enabled, and takes its rates from the revenue shares', () => {
    expect(resaleConfig({})).toBe(null);
    expect(resaleConfig({ FOLIO_RESALE_ENABLED: 'true' })).toEqual({ authorRoyaltyBps: 4000, platformFeeBps: 1000 });
    expect(resaleConfig({ FOLIO_RESALE_ENABLED: 'true', FOLIO_SPLIT_RESALE_SELLER_BPS: '3500' })).toEqual({ authorRoyaltyBps: 4000, platformFeeBps: 1500 });
    expect(() => resaleConfig({ FOLIO_RESALE_ENABLED: 'true', FOLIO_SPLIT_RESALE_SELLER_BPS: '9000' })).toThrow();
  });
  it('never loses or creates a paisa', () => {
    const s = splitResale(999n, { authorRoyaltyBps: 1500, platformFeeBps: 1000 });
    expect(s.authorRoyaltyMinor + s.platformFeeMinor + s.sellerProceedsMinor).toBe(999n);
  });
});

describe('settleResale', () => {
  it('moves ownership, revokes seller sessions and records the ledger', async () => {
    const db = world();
    expect((await settleResale(db, order, 'pay')).granted).toBe(true);
    expect(owner(db, 'seller').status).toBe('TRANSFERRED');
    expect(owner(db, 'buyer').status).toBe('ACTIVE');
    expect(db.seed.readingSession[0].revokedAt !== null).toBe(true);
    expect(db.seed.transferSettlement[0].status).toBe('PAID');
    expect(db.seed.royalty[0].netMinor).toBe(1500n);
    expect(db.seed.notification.length).toBe(3);
  });
  it('credits the seller and buyer in coins and keeps the author to the royalty', async () => {
    const split = splitResale(50000n, { authorRoyaltyBps: 4000, platformFeeBps: 500, sellerShareBps: 4000, buyerRewardBps: 1000 });
    expect(split).toEqual({ authorRoyaltyMinor: 20000n, platformFeeMinor: 5000n, sellerProceedsMinor: 20000n, buyerRewardMinor: 5000n });
    const db = world();
    await settleResale(db, { ...order, item: { ...order.item, buyerRewardMinor: 1000n } }, 'pay');
    expect(db.seed.walletEntry.map((e: any) => e.userId).sort()).toEqual(['buyer', 'seller']);
  });

  it('does not transfer twice when the same payment is replayed', async () => {
    const db = world();
    await settleResale(db, order, 'pay');
    expect((await settleResale(db, order, 'pay')).granted).toBe(false);
    expect(db.seed.royalty.length).toBe(1);
    expect(db.seed.transferSettlement.length).toBe(1);
  });
  const blockers: Array<[string, (db: any) => void]> = [
    ['a lapsed reservation', (db) => { db.seed.transferRequest[0].status = 'EXPIRED'; }],
    ['a revoked seller', (db) => { db.seed.entitlement[0].status = 'REVOKED'; }],
    ['a refunded original purchase', (db) => { db.seed.commerceOrder[0].status = 'REFUNDED'; }],
    ['a suspended buyer', (db) => { db.seed.user[1].status = 'SUSPENDED'; }],
    ['a licence without resale', (db) => { db.seed.publication[0].publishedLicence.rights.pop(); }],
    ['a buyer who already owns it', (db) => { db.seed.entitlement.push({ id: 'e2', userId: 'buyer', publicationId: 'p', status: 'ACTIVE' }); }],
    ['an amount mismatch', (db) => { db.seed.transferRequest[0].amountMinor = 1n; }],
  ];
  for (const [name, breakIt] of blockers) {
    it(`transfers nothing for ${name}`, async () => {
      const db = world();
      breakIt(db);
      const before = db.seed.entitlement[0].status;
      expect((await settleResale(db, order, 'pay')).granted).toBe(false);
      expect(db.seed.entitlement[0].status).toBe(before);
      expect((db.seed.royalty ?? []).length).toBe(0);
    });
  }
});
