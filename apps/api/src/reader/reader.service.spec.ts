import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ReaderService } from './reader.service';

describe('ReaderService', () => {
  let prisma: any;
  let storage: any;
  let service: ReaderService;

  beforeEach(() => {
    prisma = {
      userSession: { findFirst: jest.fn().mockResolvedValue({ id: 'auth-session' }) },
      publication: { findFirst: jest.fn() },
      publicationAsset: { count: jest.fn().mockResolvedValue(1), findFirst: jest.fn() },
      readerAssetJob: { findUnique: jest.fn().mockResolvedValue({ status: 'COMPLETED' }) },
      readingSession: { create: jest.fn(), update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 0 }), count: jest.fn().mockResolvedValue(0), findFirst: jest.fn() },
      $transaction: jest.fn(async (callback: (tx: any) => Promise<any>) => callback({
        $queryRaw: jest.fn().mockResolvedValue([{ pg_advisory_xact_lock: null }]),
        readingSession: {
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          count: jest.fn().mockResolvedValue(0),
          create: jest.fn().mockResolvedValue({ id: 'reader-session', expiresAt: new Date(Date.now() + 30 * 60_000), watermarkCode: 'AB12CD34' }),
        },
      })),
      readingProgress: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
      userProfile: { findUnique: jest.fn().mockResolvedValue({ displayName: 'Reader One' }) },
      bookmark: { create: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
      highlight: { create: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
      readingNote: { create: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    };
    storage = { getReaderAsset: jest.fn() };
    service = new ReaderService(prisma, storage);
  });

  const makePublication = (overrides: Record<string, unknown> = {}) => ({
    id: 'publication-1', title: 'Protected Book', status: 'PUBLISHED', priceMinor: 0n,
    publishedVersionId: 'version-1', publishedLicenceId: 'licence-1',
    creator: { status: 'ACTIVE' },
    publishedVersion: { id: 'version-1', originalFile: { status: 'CLEAN' } },
    publishedLicence: { id: 'licence-1', status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: null, expiresAt: null,
      rights: [{ rightType: 'ONLINE_READING', allowed: true }] },
    entitlements: [{ id: 'entitlement-1' }],
    ...overrides,
  });


  it('creates a reader session under a per-user database lock', async () => {
    prisma.publication.findFirst.mockResolvedValue(makePublication());
    prisma.publicationAsset.findFirst.mockResolvedValue({ kind: 'PDF_PAGE' });
    const result = await service.startSession('user-1', { authSessionId: 'auth-session' }, { publicationId: 'publication-1' });
    expect(result.sessionId).toBe('reader-session');
    expect(result.accessToken).toEqual(expect.any(String));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('denies reader session creation without an active entitlement', async () => {
    prisma.publication.findFirst.mockResolvedValue(makePublication({ entitlements: [] }));
    await expect(service.startSession('user-1', { authSessionId: 'auth-session' }, { publicationId: 'publication-1' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.readingSession.create).not.toHaveBeenCalled();
  });

  it('denies a paid publication without commercial-distribution permission', async () => {
    prisma.publication.findFirst.mockResolvedValue(makePublication({
      priceMinor: 49900n,
      publishedLicence: { id: 'licence-1', status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: null, expiresAt: null, rights: [{ rightType: 'ONLINE_READING', allowed: true }] },
    }));
    await expect(service.startSession('user-1', { authSessionId: 'auth-session' }, { publicationId: 'publication-1' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('denies reading when the original manuscript is not malware-clean', async () => {
    prisma.publication.findFirst.mockResolvedValue(makePublication({
      publishedVersion: { id: 'version-1', originalFile: { status: 'INFECTED' } },
    }));
    await expect(service.startSession('user-1', { authSessionId: 'auth-session' }, { publicationId: 'publication-1' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('denies a publication with an expired licence', async () => {
    prisma.publication.findFirst.mockResolvedValue(makePublication({
      publishedLicence: { id: 'licence-1', status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: null, expiresAt: new Date(Date.now() - 60_000), rights: [{ rightType: 'ONLINE_READING', allowed: true }] },
    }));
    await expect(service.startSession('user-1', { authSessionId: 'auth-session' }, { publicationId: 'publication-1' }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not accept an unauthenticated asset request without a reader token', async () => {
    await expect(service.getAsset('user-1', 'auth-session', 'reader-session', undefined, 1))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.readingSession.findFirst).not.toHaveBeenCalled();
  });

  it('returns only a checksum-verified derived asset after session checks', async () => {
    const body = Buffer.from('derived reader page');
    prisma.readingSession.findFirst.mockResolvedValue({
      id: 'reader-session', publicationId: 'publication-1', publicationVersionId: 'version-1', publicationLicenceId: 'licence-1',
      createdAt: new Date(),
      user: { status: 'ACTIVE', profile: { displayName: 'Reader One' } },
      authSession: { revokedAt: null, expiresAt: new Date(Date.now() + 60_000) },
      publication: {
        id: 'publication-1', status: 'PUBLISHED', publishedVersionId: 'version-1', publishedLicenceId: 'licence-1', priceMinor: 0n,
        creator: { status: 'ACTIVE' }, entitlements: [{ id: 'entitlement-1' }],
        publishedVersion: { originalFile: { status: 'CLEAN' } },
        publishedLicence: { status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: null, expiresAt: null, rights: [{ rightType: 'ONLINE_READING', allowed: true }] },
      },
    });
    const checksum = createHash('sha256').update(body).digest('hex');
    prisma.publicationAsset.findFirst.mockResolvedValue({ storageKey: 'private/key', mimeType: 'text/plain', title: 'Chapter 1', sequence: 1, checksumSha256: checksum });
    storage.getReaderAsset.mockResolvedValue(body);

    const result = await service.getAsset('user-1', 'auth-session', 'reader-session', 'raw-reader-token', 1);
    expect(result.body).toEqual(body);
    expect(result.mimeType).toBe('text/plain');
    expect(prisma.readingSession.update).toHaveBeenCalled();
    expect(storage.getReaderAsset).toHaveBeenCalledWith('private/key');
  });

  it('rejects a missing reading asset without querying storage', async () => {
    prisma.readingSession.findFirst.mockResolvedValue({
      id: 'reader-session', publicationId: 'publication-1', publicationVersionId: 'version-1', publicationLicenceId: 'licence-1', createdAt: new Date(),
      user: { status: 'ACTIVE' }, authSession: { revokedAt: null, expiresAt: new Date(Date.now() + 60_000) },
      publication: {
        id: 'publication-1', status: 'PUBLISHED', publishedVersionId: 'version-1', publishedLicenceId: 'licence-1', priceMinor: 0n,
        creator: { status: 'ACTIVE' }, entitlements: [{ id: 'entitlement-1' }], publishedVersion: { originalFile: { status: 'CLEAN' } },
        publishedLicence: { status: 'APPROVED', territoryMode: 'WORLDWIDE', validFrom: null, expiresAt: null, rights: [{ rightType: 'ONLINE_READING', allowed: true }] },
      },
    });
    prisma.publicationAsset.findFirst.mockResolvedValue(null);
    await expect(service.getAsset('user-1', 'auth-session', 'reader-session', 'raw-reader-token', 99))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(storage.getReaderAsset).not.toHaveBeenCalled();
  });
});
