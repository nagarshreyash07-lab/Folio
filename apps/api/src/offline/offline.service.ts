import { BadRequestException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { constants, createCipheriv, createHash, createHmac, createPublicKey, publicEncrypt, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { writeAudit } from '../security/audit';

export const OFFLINE_DAYS = 7;
export type LicenceRequest = { publicationId: string; deviceId: string; deviceName: string; publicKey?: string };

/** Tells a device to delete its copy. Network errors and rate limits never use this. */
export const accessEnded = (message: string) => new ForbiddenException({ message, code: 'OFFLINE_ACCESS_ENDED' });

/** Derived, never stored. Changing SESSION_SECRET makes devices download again. */
export function contentKey(licenceId: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new ServiceUnavailableException('Offline reading is not configured.');
  return createHmac('sha256', secret).update(`folio-offline:v1:${licenceId}`).digest();
}

/** iv(12) | ciphertext | tag(16), bound to this licence, edition and section. */
export function seal(key: Buffer, aad: string, body: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad));
  return Buffer.concat([iv, cipher.update(body), cipher.final(), cipher.getAuthTag()]);
}

function wrapForDevice(publicKey: string, key: Buffer) {
  try {
    const parsed = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
    if (parsed.asymmetricKeyType !== 'rsa' || (parsed.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error('weak');
    return publicEncrypt({ key: parsed, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key).toString('base64');
  } catch {
    throw new BadRequestException('The device key is not valid.');
  }
}

@Injectable()
export class OfflineService {
  constructor(private readonly prisma: PrismaService, private readonly storage: PrivateObjectStorageService) {}

  /** The same rules as online reading, plus the licence's offline right. Checked on every issue, renewal and download. */
  private async access(userId: string, publicationId: string) {
    const now = new Date();
    const book = await this.prisma.publication.findUnique({
      where: { id: publicationId },
      include: {
        creator: { select: { status: true } },
        publishedVersion: { include: { originalFile: { select: { status: true } } } },
        publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        entitlements: { where: { userId, status: 'ACTIVE', revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, take: 1 },
      },
    });
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    const entitlement = book?.entitlements[0];
    if (!book || !entitlement || user?.status !== 'ACTIVE') throw accessEnded('You no longer have access to this book.');
    const licence = book.publishedLicence;
    const allows = (right: string) => !!licence?.rights.some((r) => r.rightType === right && r.allowed);
    if (book.status !== 'PUBLISHED' || book.creator.status !== 'ACTIVE' || !book.publishedVersion || book.publishedVersion.originalFile.status !== 'CLEAN'
      || !licence || licence.status !== 'APPROVED' || licence.territoryMode !== 'WORLDWIDE'
      || (licence.validFrom && licence.validFrom > now) || (licence.expiresAt && licence.expiresAt <= now)
      || !allows('ONLINE_READING') || (!!book.priceMinor && !allows('COMMERCIAL_DISTRIBUTION'))) {
      throw accessEnded('This book is no longer available for reading.');
    }
    if (!allows('OFFLINE_ACCESS')) throw accessEnded('The author has not allowed offline reading for this book.');
    const ends = [now.getTime() + OFFLINE_DAYS * 86_400_000, entitlement.expiresAt?.getTime(), licence.expiresAt?.getTime()].filter((t): t is number => !!t);
    return { book, versionId: book.publishedVersion.id, expiresAt: new Date(Math.min(...ends)) };
  }

  private async describe(licence: { id: string; userId: string; publicationId: string; platform: string }, access: Awaited<ReturnType<OfflineService['access']>>, expiresAt: Date, publicKey?: string) {
    const assets = await this.prisma.publicationAsset.findMany({ where: { publicationVersionId: access.versionId }, orderBy: { sequence: 'asc' }, select: { kind: true } });
    if (!assets.length) throw new NotFoundException('This book is still being prepared. Try again shortly.');
    const key = contentKey(licence.id);
    const profile = await this.prisma.userProfile.findUnique({ where: { userId: licence.userId }, select: { displayName: true } });
    return {
      licenceId: licence.id, publicationId: licence.publicationId, versionId: access.versionId, title: access.book.title,
      assetKind: assets[0]!.kind, assetCount: assets.length,
      expiresAt: expiresAt.toISOString(), serverTime: new Date().toISOString(),
      watermark: `FOLIO • ${profile?.displayName?.trim() || `Reader-${licence.userId.slice(0, 8)}`} • ${licence.id.slice(0, 8).toUpperCase()}`,
      keyId: createHash('sha256').update(key).digest('hex').slice(0, 16),
      // A browser gets the key wrapped to a key pair it cannot export. Android keeps it in the Keystore-backed store.
      ...(licence.platform === 'web' ? { wrappedKey: wrapForDevice(publicKey!, key) } : { key: key.toString('base64') }),
    };
  }

  async issue(userId: string, request: LicenceRequest, platform: 'web' | 'android') {
    if (platform === 'web' && !request.publicKey) throw new BadRequestException('The device key is required.');
    const access = await this.access(userId, request.publicationId);
    const where = { userId_publicationId_deviceId: { userId, publicationId: request.publicationId, deviceId: request.deviceId } };
    const existing = await this.prisma.offlineLicence.findUnique({ where });
    if (existing?.revokedBy === 'ADMIN') throw accessEnded('Offline reading was switched off for this device.');
    const id = existing?.id ?? randomUUID();
    const data = { deviceName: request.deviceName.trim().slice(0, 80) || 'Device', platform, expiresAt: access.expiresAt, revokedAt: null, revokedBy: null, renewedAt: new Date() };
    // Validate the device key and the assets before recording anything.
    const result = await this.describe({ id, userId, publicationId: request.publicationId, platform }, access, access.expiresAt, request.publicKey);
    await this.prisma.$transaction(async (tx) => {
      await tx.offlineLicence.upsert({ where, create: { id, userId, publicationId: request.publicationId, deviceId: request.deviceId, ...data }, update: data });
      if (!existing || existing.revokedAt) await writeAudit(tx, userId, 'OFFLINE_LICENCE_ISSUED', 'OfflineLicence', id, { publicationId: request.publicationId, platform });
    });
    return result;
  }

  private async owned(userId: string, id: string) {
    const licence = await this.prisma.offlineLicence.findFirst({ where: { id, userId } });
    if (!licence || licence.revokedAt) throw accessEnded('This offline copy is no longer licensed.');
    return licence;
  }

  private async stillAllowed(licence: { id: string; userId: string; publicationId: string }) {
    try {
      return await this.access(licence.userId, licence.publicationId);
    } catch (error) {
      if (error instanceof ForbiddenException) {
        await this.prisma.offlineLicence.updateMany({ where: { id: licence.id, revokedAt: null }, data: { revokedAt: new Date(), revokedBy: 'ACCESS' } });
      }
      throw error;
    }
  }

  async renew(userId: string, id: string, deviceId: string, publicKey?: string) {
    const licence = await this.owned(userId, id);
    if (licence.deviceId !== deviceId) throw accessEnded('This licence belongs to another device.');
    const access = await this.stillAllowed(licence);
    const result = await this.describe(licence, access, access.expiresAt, publicKey);
    // Guarded so a revocation that lands during the renewal wins.
    const changed = await this.prisma.offlineLicence.updateMany({ where: { id, revokedAt: null }, data: { expiresAt: access.expiresAt, renewedAt: new Date() } });
    if (!changed.count) throw accessEnded('This offline copy is no longer licensed.');
    return result;
  }

  async asset(userId: string, id: string, sequence: number) {
    const licence = await this.owned(userId, id);
    if (licence.expiresAt <= new Date()) throw new ForbiddenException('Renew this licence before downloading.');
    const { versionId } = await this.stillAllowed(licence);
    const asset = await this.prisma.publicationAsset.findFirst({ where: { publicationVersionId: versionId, sequence }, select: { storageKey: true, checksumSha256: true } });
    if (!asset) throw new NotFoundException('Reading section not found.');
    const body = await this.storage.getReaderAsset(asset.storageKey);
    if (createHash('sha256').update(body).digest('hex') !== asset.checksumSha256) throw new ServiceUnavailableException('The reading asset failed its integrity check.');
    return seal(contentKey(id), `${id}:${versionId}:${sequence}`, body);
  }

  async remove(userId: string, id: string) {
    const changed = await this.prisma.offlineLicence.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date(), revokedBy: 'USER' } });
    return { removed: changed.count === 1 };
  }
}
