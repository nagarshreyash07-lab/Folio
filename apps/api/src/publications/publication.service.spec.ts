import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PublicationService } from './publication.service';

function harness() {
  const tx: any = {
    publication: {
      findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn(), findUnique: jest.fn(),
    },
    licenceRecord: { findFirst: jest.fn() },
    publisherProfile: { findFirst: jest.fn(), upsert: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    category: { findMany: jest.fn() }, tag: { upsert: jest.fn() },
    publicationCategory: { deleteMany: jest.fn(), createMany: jest.fn() },
    publicationTag: { deleteMany: jest.fn(), createMany: jest.fn() },
    auditLog: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
    readerAssetJob: { upsert: jest.fn().mockResolvedValue({ id: 'reader-job-1' }) },
    $queryRaw: jest.fn(),
  };
  const prisma: any = {
    $transaction: jest.fn(async (callback: any) => callback(tx)),
    publication: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
    category: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findFirst: jest.fn() },
    publisherProfile: { findFirst: jest.fn() },
  };
  const storage: any = { putQuarantinedObject: jest.fn(), promoteQuarantinedObject: jest.fn(), deleteObject: jest.fn(), getProtectedObject: jest.fn() };
  const scanner: any = { scan: jest.fn().mockResolvedValue('CLEAN') };
  return { service: new PublicationService(prisma, storage, scanner), prisma, tx, storage, scanner };
}

describe('PublicationService — Phase 6', () => {
  it('only updates draft or rejected publications owned by the caller', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue(null);
    await expect(service.updateMine('reader-1', 'pub-1', { title: 'Changed title' })).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.publication.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'pub-1', creatorId: 'reader-1', status: { in: ['DRAFT', 'REJECTED'] } },
    }));
    expect(tx.publication.update).not.toHaveBeenCalled();
  });

  it('refuses publishing without a current clean manuscript version', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue({ id: 'pub-1', title: 'Book', priceMinor: null, versions: [] });
    await expect(service.publish('admin-1', 'pub-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.licenceRecord.findFirst).not.toHaveBeenCalled();
  });

  it('stops an administrator publishing their own book', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue({ id: 'pub-1', creatorId: 'admin-1', title: 'Book', priceMinor: 0n, versions: [] });
    await expect(service.publish('admin-1', 'pub-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.publication.updateMany).not.toHaveBeenCalled();
  });

  it('requires an explicit price; zero is the free-publication setting', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue({ id: 'pub-1', title: 'Book', priceMinor: null, versions: [{ id: 'version-1', originalFile: { status: 'CLEAN' } }] });
    await expect(service.publish('admin-1', 'pub-1')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.licenceRecord.findFirst).not.toHaveBeenCalled();
  });

  it('requires an exact-version approved worldwide licence with online reading rights', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue({ id: 'pub-1', title: 'Book', priceMinor: 0n, currency: null, versions: [{ id: 'version-1', originalFile: { status: 'CLEAN' } }] });
    tx.licenceRecord.findFirst.mockResolvedValue({ id: 'licence-1', rights: [{ rightType: 'ONLINE_READING', allowed: false }] });
    await expect(service.publish('admin-1', 'pub-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.licenceRecord.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ publicationId: 'pub-1', publicationVersionId: 'version-1', status: 'APPROVED', territoryMode: 'WORLDWIDE' }),
    }));
    expect(tx.publication.updateMany).not.toHaveBeenCalled();
  });

  it('requires a currency code before publishing a paid publication', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue({ id: 'pub-1', title: 'Book', priceMinor: 500n, currency: null, versions: [{ id: 'version-1', originalFile: { status: 'CLEAN' } }] });
    await expect(service.publish('admin-1', 'pub-1')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.licenceRecord.findFirst).not.toHaveBeenCalled();
  });

  it('requires commercial distribution rights for paid publications', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue({ id: 'pub-1', title: 'Book', priceMinor: 500n, currency: 'INR', versions: [{ id: 'version-1', originalFile: { status: 'CLEAN' } }] });
    tx.licenceRecord.findFirst.mockResolvedValue({ id: 'licence-1', rights: [{ rightType: 'ONLINE_READING', allowed: true }, { rightType: 'COMMERCIAL_DISTRIBUTION', allowed: false }] });
    await expect(service.publish('admin-1', 'pub-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.publication.updateMany).not.toHaveBeenCalled();
  });

  it('sets immutable published version and licence pointers on a successful publication', async () => {
    const { service, tx } = harness();
    tx.publication.findFirst.mockResolvedValue({ id: 'pub-1', title: 'Book', priceMinor: 0n, currency: null, versions: [{ id: 'version-1', originalFile: { status: 'CLEAN' } }] });
    tx.licenceRecord.findFirst.mockResolvedValue({ id: 'licence-1', rights: [{ rightType: 'ONLINE_READING', allowed: true }] });
    tx.publication.updateMany.mockResolvedValue({ count: 1 });
    const result = await service.publish('admin-1', 'pub-1');
    expect(result.status).toBe('PUBLISHED');
    expect(tx.publication.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'PUBLISHED', publishedVersionId: 'version-1', publishedLicenceId: 'licence-1' }),
    }));
    expect(tx.readerAssetJob.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { publicationVersionId: 'version-1' } }));
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it('public catalogue query always scopes results to the published version and licence', async () => {
    const { service, prisma } = harness();
    await service.listPublic({ page: 1, pageSize: 24, sort: 'recent' });
    const where = prisma.publication.findMany.mock.calls[0][0].where;
    const base = where.AND[0];
    expect(base.status).toBe('PUBLISHED');
    expect(base.publishedVersion.is.originalFile.is.status).toBe('CLEAN');
    expect(base.publishedLicence.is.status).toBe('APPROVED');
    expect(base.publishedLicence.is.territoryMode).toBe('WORLDWIDE');
  });

  it('rejects unrecognised cover formats such as SVG before writing storage', async () => {
    const { service, storage } = harness();
    await expect(service.uploadCover('author-1', 'pub-1', {
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), size: 40, originalname: 'cover.svg',
    } as Express.Multer.File)).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.putQuarantinedObject).not.toHaveBeenCalled();
  });
});
