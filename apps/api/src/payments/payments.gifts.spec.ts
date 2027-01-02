import { PaymentsService } from './payments.service';
import { ForbiddenException, ConflictException } from '@nestjs/common';

it('lists only the caller’s gifts, with names and no emails', async () => {
  const history = jest.fn().mockResolvedValue([{ actorUserId: 'me', entitlement: { userId: 'them' }, metadata: { orderId: 'o1' }, createdAt: new Date() }]);
  const prisma = {
    entitlementHistory: { findMany: history },
    commerceOrder: { findMany: jest.fn().mockResolvedValue([{ id: 'o1', status: 'REFUNDED', subtotalMinor: 10000n, items: [{ titleSnapshot: 'Book' }] }]) },
    userProfile: { findMany: jest.fn().mockResolvedValue([{ userId: 'them', displayName: 'Asha' }]) },
  };
  const rows = await new PaymentsService(prisma as any, {} as any).getMyGifts('me');
  expect(history.mock.calls[0][0].where.OR).toEqual([{ actorUserId: 'me' }, { entitlement: { userId: 'me' } }]);
  expect(rows).toEqual([expect.objectContaining({ direction: 'SENT', name: 'Asha', reversed: true, amountMinor: '10000' })]);
  expect(JSON.stringify(rows)).not.toContain('email');
});

it('blocks a Razorpay gift between a blocked pair', async () => {
  const tx = {
    $queryRaw: jest.fn(),
    commerceOrder: { findUnique: jest.fn().mockResolvedValue(null) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'recipient', status: 'ACTIVE' }) },
    userBlock: { findFirst: jest.fn().mockResolvedValue({ id: 'blocked-link' }) },
  };
  const prisma = { $transaction: jest.fn(async (work: (client: any) => unknown) => work(tx)) };
  const razorpay = { isConfigured: jest.fn().mockReturnValue(true) };
  await expect(new PaymentsService(prisma as any, razorpay as any).createGiftCheckout('buyer', {
    recipientUserId: 'recipient', publicationId: '00000000-0000-4000-8000-000000000001', idempotencyKey: 'gift-blocked-key',
  })).rejects.toBeInstanceOf(ForbiddenException);
});

it('rejects a gift when the recipient already owns the publication', async () => {
  const tx = {
    $queryRaw: jest.fn(),
    commerceOrder: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'recipient', status: 'ACTIVE' }) },
    userBlock: { findFirst: jest.fn().mockResolvedValue(null) },
    publication: {
      findUnique: jest.fn().mockResolvedValue({
        id: '00000000-0000-4000-8000-000000000001',
        status: 'PUBLISHED',
        publishedVersionId: 'version',
        publishedLicenceId: 'licence',
        creatorId: 'author',
        priceMinor: 1000n,
        currency: 'INR',
        creator: { id: 'author', status: 'ACTIVE' },
        publishedVersion: { id: 'version', originalFile: { status: 'CLEAN' } },
        publishedLicence: { id: 'licence', status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: null, expiresAt: null, publicationVersionId: 'version', rights: [{ rightType: 'ONLINE_READING', allowed: true }, { rightType: 'COMMERCIAL_DISTRIBUTION', allowed: true }] },
      }),
    },
    entitlement: { findUnique: jest.fn().mockResolvedValue({ id: 'entitlement', status: 'ACTIVE' }) },
  };
  const prisma = { $transaction: jest.fn(async (work: (client: any) => unknown) => work(tx)) };
  const razorpay = { isConfigured: jest.fn().mockReturnValue(true) };
  await expect(new PaymentsService(prisma as any, razorpay as any).createGiftCheckout('buyer', {
    recipientUserId: 'recipient', publicationId: '00000000-0000-4000-8000-000000000001', idempotencyKey: 'gift-owned-key',
  })).rejects.toBeInstanceOf(ConflictException);
});

it('does not create a second provider gift for a reused idempotency key', async () => {
  const tx = {
    $queryRaw: jest.fn(),
    commerceOrder: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'order',
        giftRecipientId: 'recipient',
        status: 'AWAITING_PAYMENT',
        providerOrderId: 'provider-order',
        provider: 'RAZORPAY',
        currency: 'INR',
        subtotalMinor: 1000n,
        coinUsedMinor: 0n,
        items: [{ publicationId: '00000000-0000-4000-8000-000000000001' }],
      }),
    },
  };
  const prisma = { $transaction: jest.fn(async (work: (client: any) => unknown) => work(tx)) };
  const razorpay = { isConfigured: jest.fn().mockReturnValue(true), getPublicKeyId: jest.fn().mockReturnValue('key') };
  const result = await new PaymentsService(prisma as any, razorpay as any).createGiftCheckout('buyer', {
    recipientUserId: 'recipient', publicationId: '00000000-0000-4000-8000-000000000001', idempotencyKey: 'gift-repeat-key',
  });
  expect(result).toEqual(expect.objectContaining({ providerOrderId: 'provider-order', status: 'AWAITING_PAYMENT' }));
});
