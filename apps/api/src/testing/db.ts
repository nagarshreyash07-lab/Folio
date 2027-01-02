/**
 * Helpers for tests that need a real PostgreSQL database with the migrations applied.
 * They run only when TEST_DATABASE_URL is set, and EMPTY that database. Never point it at real data.
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const url = process.env.TEST_DATABASE_URL;
if (url && !/test/i.test(new URL(url).pathname)) throw new Error('TEST_DATABASE_URL must name a database containing "test"; it is emptied.');

export const dbDescribe = url ? describe : describe.skip;
export const testClient = () => new PrismaClient({
  datasources: { db: { url: url ?? 'postgresql://folio:folio_dev_only@localhost:5432/folio_unused_test?schema=public' } },
});

export async function resetDb(db: PrismaClient) {
  const tables = await db.$queryRawUnsafe<{ tablename: string }[]>(`SELECT tablename::text FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

export async function makeUser(db: PrismaClient, name: string, roles: string[] = []) {
  const user = await db.user.create({ data: { email: `${name}-${randomUUID().slice(0, 8)}@test.local`, passwordHash: 'x', status: 'ACTIVE', emailVerifiedAt: new Date() } });
  for (const role of roles) {
    const r = await db.role.upsert({ where: { name: role }, create: { name: role }, update: {} });
    await db.userRole.create({ data: { userId: user.id, roleId: r.id } });
  }
  return user;
}

export async function makeBook(db: PrismaClient, authorId: string, priceMinor = 10_000n, rights = ['ONLINE_READING', 'COMMERCIAL_DISTRIBUTION', 'RESALE', 'OFFLINE_ACCESS']) {
  const tag = randomUUID();
  const publication = await db.publication.create({ data: { creatorId: authorId, title: `Book ${tag.slice(0, 6)}`, status: 'PUBLISHED', priceMinor, currency: 'INR', publishedAt: new Date() } });
  const file = await db.publicationFile.create({ data: { storageKey: `orig/${tag}`, bucketName: 'b', originalName: 'b.pdf', detectedMime: 'application/pdf', sizeBytes: 1n, checksumSha256: 'a'.repeat(64), status: 'CLEAN' } });
  const version = await db.publicationVersion.create({ data: { publicationId: publication.id, versionNumber: 1, originalFileId: file.id, checksumSha256: 'a'.repeat(64) } });
  const licence = await db.licenceRecord.create({ data: { publicationId: publication.id, publicationVersionId: version.id, rightsHolderId: authorId, status: 'APPROVED', licenceType: 'AUTHOR', rightsHolderName: 'A', ownershipBasis: 'own work', rights: { create: rights.map((rightType) => ({ rightType: rightType as any, allowed: true })) } } });
  return db.publication.update({ where: { id: publication.id }, data: { publishedVersionId: version.id, publishedLicenceId: licence.id } });
}

/** Stands in for Razorpay in tests only: it never talks to a provider. */
export function fakeRazorpay() {
  const payments = new Map<string, any>();
  let n = 0;
  return {
    payments,
    isConfigured: () => true,
    getPublicKeyId: () => 'rzp_test_fake',
    createOrder: async (i: { amountMinor: bigint }) => ({ id: `order_${++n}_${randomUUID().slice(0, 6)}`, amount: Number(i.amountMinor), currency: 'INR', status: 'created' }),
    createRefund: async () => ({ id: `rfnd_${++n}_${randomUUID().slice(0, 6)}`, status: 'processed' }),
    verifyCheckoutSignature: () => true,
    fetchPayment: async (id: string) => payments.get(id),
    fetchOrderPayments: async (orderId: string) => ({ items: [...payments.values()].filter((p) => p.order_id === orderId) }),
  };
}

/** Records a captured payment in the fake and runs the normal verification path. */
export async function capture(service: any, razorpay: ReturnType<typeof fakeRazorpay>, userId: string, checkout: any) {
  const id = `pay_${randomUUID().slice(0, 12)}`;
  razorpay.payments.set(id, { id, order_id: checkout.providerOrderId, amount: Number(checkout.amountMinor), currency: 'INR', status: 'captured' });
  return service.verifyCheckout(userId, checkout.orderId, { razorpay_order_id: checkout.providerOrderId, razorpay_payment_id: id, razorpay_signature: 's' });
}
