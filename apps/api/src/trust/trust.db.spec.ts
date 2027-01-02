import 'reflect-metadata';
import { ROLES_KEY } from '../auth/roles.decorator';
import { randomUUID } from 'node:crypto';
import { dbDescribe, makeBook, makeUser, resetDb, testClient } from '../testing/db';
import { AdminWithdrawalsController } from '../withdrawals/withdrawals.controller';
import { AdminTrustController } from './trust.controller';
import { TrustService } from './trust.service';

describe('admin permissions', () => {
  it('limits both admin controllers to administrators, and coin settings to super administrators', () => {
    for (const controller of [AdminTrustController, AdminWithdrawalsController]) {
      expect(Reflect.getMetadata(ROLES_KEY, controller)).toEqual(['ADMINISTRATOR', 'SUPER_ADMINISTRATOR']);
      expect(Reflect.getMetadata('__guards__', controller).map((g: any) => g.name)).toEqual(['SessionGuard', 'RolesGuard']);
    }
    expect(Reflect.getMetadata(ROLES_KEY, AdminWithdrawalsController.prototype.save)).toEqual(['SUPER_ADMINISTRATOR']);
  });
});

dbDescribe('disputes and ownership against the real schema', () => {
  const db = testClient();
  const service = new TrustService(db as any);
  beforeAll(() => resetDb(db));
  afterAll(() => db.$disconnect());

  it('takes one open dispute per own order, and another person decides it', async () => {
    const [buyer, admin, other] = [await makeUser(db, 'buyer'), await makeUser(db, 'admin'), await makeUser(db, 'other')];
    const order = await db.commerceOrder.create({ data: { orderNumber: randomUUID().slice(0, 20), userId: buyer.id, status: 'PAID', idempotencyKey: randomUUID(), currency: 'INR', subtotalMinor: 100n, platformCommissionMinor: 10n, authorEarningsMinor: 90n } });
    await expect(service.openDispute(other.id, order.id, 'not my order at all')).rejects.toThrow('not found');
    const d = await service.openDispute(buyer.id, order.id, 'The pages are blank.');
    await expect(service.openDispute(buyer.id, order.id, 'Second dispute here')).rejects.toThrow('already');
    await expect(service.resolveDispute(buyer.id, d.id, 'RESOLVED', 'fine by me')).rejects.toThrow('your own account');
    await service.resolveDispute(admin.id, d.id, 'RESOLVED', 'Files were replaced.');
    await expect(service.resolveDispute(admin.id, d.id, 'REJECTED', 'second try')).rejects.toThrow('already closed');
    await expect(db.auditLog.count({ where: { resourceId: d.id } })).resolves.toBe(2);
  });

  it('shows who holds a book and blocks a device, leaving an audit trail', async () => {
    const [author, reader, admin] = [await makeUser(db, 'author'), await makeUser(db, 'reader'), await makeUser(db, 'admin')];
    const book = await makeBook(db, author.id);
    await db.entitlement.create({ data: { userId: reader.id, publicationId: book.id, sourceType: 'PURCHASE', status: 'ACTIVE' } });
    const device = await db.offlineLicence.create({ data: { userId: reader.id, publicationId: book.id, deviceId: randomUUID(), deviceName: 'Phone', platform: 'android', expiresAt: new Date(Date.now() + 86_400_000) } });
    const [row] = await service.ownership(admin.id, reader.email);
    expect(row).toMatchObject({ title: book.title, status: 'ACTIVE', devices: [{ id: device.id }] });
    await service.blockDevice(admin.id, device.id, 'Reported lost');
    await expect(db.offlineLicence.findUniqueOrThrow({ where: { id: device.id } })).resolves.toMatchObject({ revokedBy: 'ADMIN' });
    await expect(db.auditLog.count({ where: { action: { in: ['OWNERSHIP_VIEWED', 'OFFLINE_LICENCE_REVOKED'] } } })).resolves.toBe(2);
    await expect(service.signals(admin.id)).resolves.toEqual([]);
  });
});
