import { PaymentsService } from './payments.service';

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
