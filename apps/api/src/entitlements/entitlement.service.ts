import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AdminGrantEntitlementDto } from './dto/admin-grant-entitlement.dto';
import { publicationGrantBlockReason } from './entitlement-policy';

@Injectable()
export class EntitlementService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyLibrary(userId: string) {
    await this.expireDueEntitlements(userId);
    const rows = await this.prisma.entitlement.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { grantedAt: 'desc' }],
      take: 200,
      include: {
        publication: {
          select: {
            id: true, slug: true, title: true, subtitle: true, language: true,
            priceMinor: true, currency: true, coverMimeType: true, status: true,
            publishedVersionId: true, publishedLicenceId: true, publishedAt: true,
            creator: { select: { status: true, profile: { select: { displayName: true } } } },
            publishedVersion: {
              select: {
                id: true, versionNumber: true,
                originalFile: { select: { status: true } },
                readerAssets: { take: 1, select: { id: true } },
              },
            },
            publishedLicence: {
              select: {
                id: true, status: true, territoryMode: true, validFrom: true, expiresAt: true,
                publicationVersionId: true,
                rights: { select: { rightType: true, allowed: true } },
              },
            },
            readingProgress: {
              where: { userId }, take: 1,
              select: { currentAssetSequence: true, progressBasisPoints: true, lastReadAt: true, publicationVersionId: true },
            },
            bookmarks: {
              where: { userId }, orderBy: { createdAt: 'desc' }, take: 3,
              select: { id: true, assetSequence: true, label: true, createdAt: true, publicationVersionId: true },
            },
          },
        },
      },
    });

    const now = new Date();
    return rows.map((row) => {
      const publication = row.publication;
      const licenceBlock = publicationGrantBlockReason({
        status: publication.status,
        creator: publication.creator,
        publishedVersionId: publication.publishedVersionId,
        publishedLicenceId: publication.publishedLicenceId,
        priceMinor: publication.priceMinor,
        publishedVersion: publication.publishedVersion,
        publishedLicence: publication.publishedLicence,
      }, now);
      const statusBlock = row.status === 'ACTIVE'
        ? (publication.creator.status !== 'ACTIVE' ? 'The author account is not currently active.' : licenceBlock)
        : this.statusReason(row.status, row.suspensionReason, row.revocationReason, row.expiresAt, now);
      const versionId = publication.publishedVersionId;
      const progress = publication.readingProgress.find((item) => item.publicationVersionId === versionId) ?? null;
      return {
        id: row.id,
        status: row.status,
        sourceType: row.sourceType,
        grantedAt: row.grantedAt,
        expiresAt: row.expiresAt,
        revokedAt: row.revokedAt,
        suspendedAt: row.suspendedAt,
        reason: row.suspensionReason ?? row.revocationReason,
        accessAvailable: row.status === 'ACTIVE' && !statusBlock
          && Boolean(publication.publishedVersion?.readerAssets.length),
        accessReason: statusBlock ?? (!publication.publishedVersion?.readerAssets.length ? 'Protected reading assets are still being prepared.' : null),
        publication: {
          id: publication.id,
          slug: publication.slug,
          title: publication.title,
          subtitle: publication.subtitle,
          language: publication.language,
          priceMinor: publication.priceMinor?.toString() ?? null,
          currency: publication.currency,
          coverUrl: publication.coverMimeType ? `/api/v1/publications/${publication.id}/cover` : null,
          authorName: publication.creator.profile?.displayName ?? 'FOLIO Author',
          publishedAt: publication.publishedAt,
          versionNumber: publication.publishedVersion?.versionNumber ?? null,
        },
        progress: progress ? {
          currentAssetSequence: progress.currentAssetSequence,
          progressBasisPoints: progress.progressBasisPoints,
          lastReadAt: progress.lastReadAt,
        } : null,
        recentBookmarks: publication.bookmarks
          .filter((bookmark) => bookmark.publicationVersionId === versionId)
          .map(({ id, assetSequence, label, createdAt }) => ({ id, assetSequence, label, createdAt })),
      };
    });
  }

  async getHistory(userId: string, entitlementId: string) {
    const owned = await this.prisma.entitlement.findFirst({ where: { id: entitlementId, userId }, select: { id: true } });
    if (!owned) throw new NotFoundException('Library entitlement not found.');
    return this.prisma.entitlementHistory.findMany({
      where: { entitlementId }, orderBy: { createdAt: 'desc' }, take: 100,
      select: {
        id: true, action: true, reason: true, metadata: true, createdAt: true,
        actor: { select: { profile: { select: { displayName: true } } } },
      },
    });
  }

  async claimFreePublication(userId: string, publicationId: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(hashtextextended(${`${userId}:${publicationId}`}, 0))
  )
  SELECT 1::int AS locked FROM lock_result
`);
      const publication = await tx.publication.findUnique({
        where: { id: publicationId },
        include: {
          creator: { select: { status: true } },
          publishedVersion: { include: { originalFile: { select: { status: true } } } },
          publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        },
      });
      if (!publication) throw new NotFoundException('Publication not found.');
      if (publication.priceMinor !== 0n) throw new BadRequestException('Only publications explicitly priced at zero can be claimed for free. Paid publication checkout is not yet available.');
      const blockReason = publicationGrantBlockReason(publication, now);
      if (blockReason) throw new ForbiddenException(blockReason);

      const existing = await tx.entitlement.findUnique({ where: { userId_publicationId: { userId, publicationId } } });
      if (existing) {
        if (existing.status === 'ACTIVE' && (!existing.expiresAt || existing.expiresAt > now)) {
          return { id: existing.id, status: existing.status, alreadyActive: true, message: 'This publication is already in your library.' };
        }
        if (existing.status === 'TRANSFERRED') throw new ConflictException('This entitlement has been transferred and cannot be reclaimed by the previous account.');
        throw new ConflictException('This entitlement is not active. Contact FOLIO support if you believe access should be restored.');
      }

      const entitlement = await tx.entitlement.create({
        data: { userId, publicationId, status: 'ACTIVE', sourceType: 'FREE_CLAIM', grantedAt: now },
        select: { id: true, status: true, sourceType: true, grantedAt: true },
      });
      await tx.entitlementHistory.create({
        data: { entitlementId: entitlement.id, action: 'FREE_CLAIMED', actorUserId: userId, reason: 'Reader claimed a zero-priced publication.', metadata: { publicationId } },
      });
      return { ...entitlement, alreadyActive: false, message: 'Publication added to your library.' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async adminGrant(actorUserId: string, dto: AdminGrantEntitlementDto) {
    const now = new Date();
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt <= now)) throw new BadRequestException('Entitlement expiry must be a future date.');

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        WITH lock_result AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(hashtextextended(${`${dto.userId}:${dto.publicationId}`}, 0))
        )
        SELECT 1::int AS locked FROM lock_result
      `);
      const [recipient, publication] = await Promise.all([
        tx.user.findUnique({ where: { id: dto.userId }, select: { id: true, status: true } }),
        tx.publication.findUnique({
          where: { id: dto.publicationId },
          include: {
            creator: { select: { status: true } },
            publishedVersion: { include: { originalFile: { select: { status: true } } } },
            publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
          },
        }),
      ]);
      if (!recipient || recipient.status !== 'ACTIVE') throw new NotFoundException('An active recipient account was not found.');
      if (!publication) throw new NotFoundException('Publication not found.');
      const blockReason = publicationGrantBlockReason(publication, now);
      if (blockReason) throw new ForbiddenException(blockReason);

      const existing = await tx.entitlement.findUnique({ where: { userId_publicationId: { userId: dto.userId, publicationId: dto.publicationId } } });
      if (existing?.status === 'TRANSFERRED') throw new ConflictException('A transferred entitlement cannot be restored through an administrative grant.');
      if (existing?.status === 'ACTIVE' && (!existing.expiresAt || existing.expiresAt > now)) throw new ConflictException('The recipient already has active access.');
      if (existing && ['ACTIVE', 'SUSPENDED'].includes(existing.status) && existing.expiresAt && existing.expiresAt <= now) {
        await tx.entitlementHistory.create({
          data: { entitlementId: existing.id, actorUserId, action: 'EXPIRED', reason: 'Previous entitlement had reached its expiry date before this administrative re-grant.' },
        });
      }

      let entitlement: { id: string; status: string; sourceType: string; expiresAt: Date | null };
      if (existing) {
        const changed = await tx.entitlement.updateMany({
          where: { id: existing.id, status: existing.status },
          data: {
            status: 'ACTIVE', sourceType: 'ADMIN_GRANT', grantedAt: now, grantedById: actorUserId,
            expiresAt, suspendedAt: null, suspensionReason: null, revokedAt: null, revocationReason: null,
          },
        });
        if (changed.count !== 1) throw new ConflictException('The entitlement changed during this grant. Refresh and retry.');
        entitlement = await tx.entitlement.findUniqueOrThrow({
          where: { id: existing.id }, select: { id: true, status: true, sourceType: true, expiresAt: true },
        });
      } else {
        entitlement = await tx.entitlement.create({
          data: { userId: dto.userId, publicationId: dto.publicationId, status: 'ACTIVE', sourceType: 'ADMIN_GRANT', grantedAt: now, grantedById: actorUserId, expiresAt },
          select: { id: true, status: true, sourceType: true, expiresAt: true },
        });
      }
      await tx.entitlementHistory.create({
        data: {
          entitlementId: entitlement.id, action: existing ? 'ADMIN_REGRANTED' : 'ADMIN_GRANTED',
          actorUserId, reason: dto.reason.trim(), metadata: { publicationId: dto.publicationId, userId: dto.userId, expiresAt: expiresAt?.toISOString() ?? null, previousSourceType: existing?.sourceType ?? null, previousSourceOrderId: existing?.sourceOrderId ?? null },
        },
      });
      return entitlement;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async adminSuspend(actorUserId: string, entitlementId: string, reason: string) {
    return this.changeActiveEntitlement(actorUserId, entitlementId, reason, 'SUSPENDED');
  }

  async adminRevoke(actorUserId: string, entitlementId: string, reason: string) {
    return this.changeActiveEntitlement(actorUserId, entitlementId, reason, 'REVOKED');
  }

  async adminResume(actorUserId: string, entitlementId: string, reason: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.entitlement.findUnique({ where: { id: entitlementId }, include: { user: { select: { status: true } }, publication: {
        include: {
          creator: { select: { status: true } },
          publishedVersion: { include: { originalFile: { select: { status: true } } } },
          publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        },
      } } });
      if (!existing) throw new NotFoundException('Entitlement not found.');
      if (existing.status !== 'SUSPENDED') throw new ConflictException('Only suspended entitlements can be resumed.');
      if (existing.user.status !== 'ACTIVE') throw new ForbiddenException('Access cannot be resumed while the reader account is inactive.');
      if (existing.expiresAt && existing.expiresAt <= now) {
        const changed = await tx.entitlement.updateMany({ where: { id: entitlementId, status: 'SUSPENDED' }, data: { status: 'EXPIRED' } });
        if (changed.count === 1) await tx.entitlementHistory.create({ data: { entitlementId, actorUserId, action: 'EXPIRED', reason: 'Suspended entitlement reached its expiry date.' } });
        return { id: entitlementId, status: 'EXPIRED' as const };
      }
      const blockReason = publicationGrantBlockReason(existing.publication, now);
      if (blockReason) throw new ForbiddenException(`Access cannot be resumed: ${blockReason}`);
      const changed = await tx.entitlement.updateMany({ where: { id: entitlementId, status: 'SUSPENDED' }, data: { status: 'ACTIVE', suspendedAt: null, suspensionReason: null } });
      if (changed.count !== 1) throw new ConflictException('The entitlement changed during this operation. Refresh and retry.');
      await tx.entitlementHistory.create({ data: { entitlementId, actorUserId, action: 'ADMIN_RESUMED', reason: reason.trim() } });
      return { id: entitlementId, status: 'ACTIVE' as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }).then((result) => {
      if (result.status === 'EXPIRED') throw new ConflictException('This entitlement has expired and cannot be resumed.');
      return result;
    });
  }

  private async changeActiveEntitlement(actorUserId: string, entitlementId: string, reason: string, nextStatus: 'SUSPENDED' | 'REVOKED') {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.entitlement.findUnique({ where: { id: entitlementId }, select: { id: true, status: true } });
      if (!existing) throw new NotFoundException('Entitlement not found.');
      if (nextStatus === 'SUSPENDED' && existing.status !== 'ACTIVE') throw new ConflictException('Only active entitlements can be suspended.');
      if (nextStatus === 'REVOKED' && !['ACTIVE', 'SUSPENDED'].includes(existing.status)) throw new ConflictException('Only active or suspended entitlements can be revoked.');
      const changed = await tx.entitlement.updateMany({
        where: { id: entitlementId, status: existing.status },
        data: nextStatus === 'SUSPENDED'
          ? { status: 'SUSPENDED', suspendedAt: now, suspensionReason: reason.trim() }
          : { status: 'REVOKED', revokedAt: now, revocationReason: reason.trim(), suspendedAt: null, suspensionReason: null },
      });
      if (changed.count !== 1) throw new ConflictException('The entitlement changed during this operation. Refresh and retry.');
      await tx.entitlementHistory.create({
        data: { entitlementId, actorUserId, action: nextStatus === 'SUSPENDED' ? 'ADMIN_SUSPENDED' : 'ADMIN_REVOKED', reason: reason.trim() },
      });
      return { id: entitlementId, status: nextStatus };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async expireDueEntitlements(userId?: string) {
    const now = new Date();
    for (let batch = 0; batch < 5; batch += 1) {
      const changedCount = await this.prisma.$transaction(async (tx) => {
        const due = await tx.entitlement.findMany({
          where: { ...(userId ? { userId } : {}), status: { in: ['ACTIVE', 'SUSPENDED'] }, expiresAt: { lte: now } },
          take: 200, select: { id: true, status: true, expiresAt: true },
        });
        for (const item of due) {
          const updated = await tx.entitlement.updateMany({ where: { id: item.id, status: item.status, expiresAt: { lte: now } }, data: { status: 'EXPIRED' } });
          if (updated.count === 1) {
            await tx.entitlementHistory.create({
              data: { entitlementId: item.id, action: 'EXPIRED', reason: 'Entitlement reached its configured expiry date.' },
            });
          }
        }
        return due.length;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (changedCount < 200) break;
    }
  }

  private statusReason(status: string, suspensionReason: string | null, revocationReason: string | null, expiresAt: Date | null, now: Date) {
    if (status === 'SUSPENDED') return suspensionReason || 'Access has been temporarily suspended.';
    if (status === 'REVOKED') return revocationReason || 'Access has been revoked.';
    if (status === 'TRANSFERRED') return 'This reading entitlement has been transferred to another account.';
    if (status === 'EXPIRED' || (expiresAt && expiresAt <= now)) return 'This reading entitlement has expired.';
    return 'Reading access is not active.';
  }
}
