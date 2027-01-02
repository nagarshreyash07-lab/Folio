import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EntitlementService } from './entitlement.service';

const publication = () => ({
  id: 'publication-1', status: 'PUBLISHED', priceMinor: 0n,
  publishedVersionId: 'version-1', publishedLicenceId: 'licence-1',
  creator: { status: 'ACTIVE' },
  publishedVersion: { id: 'version-1', originalFile: { status: 'CLEAN' } },
  publishedLicence: {
    id: 'licence-1', status: 'APPROVED', territoryMode: 'WORLDWIDE',
    validFrom: new Date('2026-01-01T00:00:00.000Z'), expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    publicationVersionId: 'version-1', rights: [{ rightType: 'ONLINE_READING', allowed: true }],
  },
});

function setup() {
  const tx: any = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    publication: { findUnique: jest.fn().mockResolvedValue(publication()) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'reader-1', status: 'ACTIVE' }) },
    entitlement: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'entitlement-1', status: 'ACTIVE', sourceType: 'FREE_CLAIM', grantedAt: new Date() }),
      update: jest.fn().mockResolvedValue({ id: 'entitlement-1', status: 'ACTIVE', sourceType: 'ADMIN_GRANT', expiresAt: null }),
    },
    entitlementHistory: { create: jest.fn().mockResolvedValue({ id: 'history-1' }) },
  };
  const prisma: any = { $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)) };
  return { service: new EntitlementService(prisma), prisma, tx };
}

describe('EntitlementService issuance', () => {
  it('creates an entitlement and a history record for a valid free claim', async () => {
    const { service, tx } = setup();
    const result = await service.claimFreePublication('reader-1', 'publication-1');
    expect(result).toMatchObject({ id: 'entitlement-1', status: 'ACTIVE', alreadyActive: false });
    expect(tx.entitlement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ sourceType: 'FREE_CLAIM' }) }));
    expect(tx.entitlementHistory.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'FREE_CLAIMED', actorUserId: 'reader-1' }) }));
  });

  it('returns an existing active free entitlement without creating a duplicate', async () => {
    const { service, tx } = setup();
    tx.entitlement.findUnique.mockResolvedValue({ id: 'existing-1', status: 'ACTIVE', expiresAt: null });
    const result = await service.claimFreePublication('reader-1', 'publication-1');
    expect(result).toMatchObject({ id: 'existing-1', alreadyActive: true });
    expect(tx.entitlement.create).not.toHaveBeenCalled();
  });

  it('does not issue free entitlements for paid or unpriced publications', async () => {
    const { service, tx } = setup();
    tx.publication.findUnique.mockResolvedValue({ ...publication(), priceMinor: 250n });
    await expect(service.claimFreePublication('reader-1', 'publication-1')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.entitlement.create).not.toHaveBeenCalled();
  });

  it('fails closed when the current publication licence does not permit reading', async () => {
    const { service, tx } = setup();
    tx.publication.findUnique.mockResolvedValue({ ...publication(), publishedLicence: { ...publication().publishedLicence, rights: [{ rightType: 'ONLINE_READING', allowed: false }] } });
    await expect(service.claimFreePublication('reader-1', 'publication-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.entitlement.create).not.toHaveBeenCalled();
  });

  it('does not let a reader reclaim an entitlement that has been transferred', async () => {
    const { service, tx } = setup();
    tx.entitlement.findUnique.mockResolvedValue({ id: 'entitlement-1', status: 'TRANSFERRED', expiresAt: null });
    await expect(service.claimFreePublication('reader-1', 'publication-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.entitlement.create).not.toHaveBeenCalled();
  });

  it('requires an active recipient before an administrator can grant access', async () => {
    const { service, tx } = setup();
    tx.user.findUnique.mockResolvedValue({ id: 'reader-1', status: 'SUSPENDED' });
    await expect(service.adminGrant('admin-1', { userId: 'reader-1', publicationId: 'publication-1', reason: 'Approved support exception' })).rejects.toBeInstanceOf(NotFoundException);
  });
});
