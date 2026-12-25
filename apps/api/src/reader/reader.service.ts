import {
  ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { StartReadingSessionDto } from './dto/start-reading-session.dto';
import { UpdateReadingProgressDto } from './dto/update-reading-progress.dto';
import { CreateBookmarkDto } from './dto/create-bookmark.dto';
import { CreateHighlightDto } from './dto/create-highlight.dto';
import { CreateReadingNoteDto } from './dto/create-reading-note.dto';

const READER_IDLE_MS = 30 * 60 * 1000;
const READER_ABSOLUTE_MS = 8 * 60 * 60 * 1000;
const MAX_ACTIVE_READER_SESSIONS = 3;

type ReaderRequestContext = { authSessionId: string; userAgent?: string; ipAddress?: string };

@Injectable()
export class ReaderService {
  constructor(private readonly prisma: PrismaService, private readonly storage: PrivateObjectStorageService) {}

  async startSession(userId: string, context: ReaderRequestContext, dto: StartReadingSessionDto) {
    if (!context.authSessionId) throw new UnauthorizedException('A valid account session is required.');
    const now = new Date();
    const accountSession = await this.prisma.userSession.findFirst({
      where: { id: context.authSessionId, userId, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (!accountSession) throw new UnauthorizedException('Your account session is no longer active. Sign in again.');

    const publication = await this.prisma.publication.findFirst({
      where: { id: dto.publicationId, status: 'PUBLISHED' },
      include: {
        creator: { select: { status: true } },
        publishedVersion: { include: { originalFile: { select: { status: true } } } },
        publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
        entitlements: { where: { userId, status: 'ACTIVE', revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, take: 1, select: { id: true } },
      },
    });
    if (!publication || !publication.publishedVersion || !publication.publishedLicence) {
      throw new NotFoundException('This publication is not currently available for protected reading.');
    }
    this.assertCurrentPublicationAccess(publication, now);
    if (publication.creator.status !== 'ACTIVE' || !publication.entitlements.length) {
      throw new ForbiddenException('An active reading entitlement is required for this publication.');
    }
    if (publication.publishedVersion.originalFile.status !== 'CLEAN') {
      throw new ForbiddenException('The original manuscript is not cleared for protected reading.');
    }

    const assetCount = await this.prisma.publicationAsset.count({ where: { publicationVersionId: publication.publishedVersionId! } });
    if (assetCount < 1) {
      const job = await this.prisma.readerAssetJob.findUnique({ where: { publicationVersionId: publication.publishedVersionId! }, select: { status: true } });
      if (job?.status === 'FAILED') throw new ConflictException('The protected reading version could not be prepared. Support must review the processing failure.');
      throw new ConflictException('Protected reading assets are still being prepared. Please try again shortly.');
    }

    const accessToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(accessToken).digest('hex');
    const watermarkCode = randomBytes(4).toString('hex').toUpperCase();
    const expiresAt = new Date(now.getTime() + READER_IDLE_MS);
    // Serialize session creation per user so parallel starts cannot exceed the device/session cap.
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        WITH lock_result AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))
        )
        SELECT 1::int AS locked FROM lock_result
      `);
      await tx.readingSession.updateMany({
        where: { userId, revokedAt: null, expiresAt: { lte: now } },
        data: { revokedAt: now },
      });
      const activeCount = await tx.readingSession.count({ where: { userId, revokedAt: null, expiresAt: { gt: now } } });
      if (activeCount >= MAX_ACTIVE_READER_SESSIONS) {
        throw new ConflictException(`You already have ${MAX_ACTIVE_READER_SESSIONS} active reading sessions. Close an existing reader first.`);
      }
      return tx.readingSession.create({
        data: {
          userId,
          publicationId: publication.id,
          publicationVersionId: publication.publishedVersionId!,
          publicationLicenceId: publication.publishedLicenceId!,
          authSessionId: context.authSessionId,
          tokenHash,
          watermarkCode,
          userAgent: context.userAgent?.slice(0, 512) ?? null,
          ipHash: context.ipAddress && process.env.SESSION_SECRET ? createHmac('sha256', process.env.SESSION_SECRET).update(context.ipAddress).digest('hex') : null,
          expiresAt,
        },
        select: { id: true, expiresAt: true, watermarkCode: true },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    const [progress, userProfile] = await Promise.all([
      this.prisma.readingProgress.findUnique({ where: { userId_publicationId: { userId, publicationId: publication.id } }, select: { currentAssetSequence: true, progressBasisPoints: true, publicationVersionId: true } }),
      this.prisma.userProfile.findUnique({ where: { userId }, select: { displayName: true } }),
    ]);
    const assetKind = publication.publishedVersion.originalFile.status === 'CLEAN'
      ? await this.getAssetKind(publication.publishedVersionId!)
      : null;
    if (!assetKind) {
      await this.prisma.readingSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      throw new ConflictException('No supported protected reading assets are available.');
    }
    const readerName = userProfile?.displayName?.trim() || `Reader-${userId.slice(0, 8)}`;
    const watermark = `FOLIO • ${readerName} • ${now.toISOString().slice(0, 10)} • ${watermarkCode}`;
    return {
      sessionId: session.id,
      accessToken,
      title: publication.title,
      assetKind,
      assetCount,
      currentAssetSequence: Math.min(assetCount, Math.max(1, progress?.publicationVersionId === publication.publishedVersionId ? progress.currentAssetSequence : 1)),
      progressBasisPoints: progress?.publicationVersionId === publication.publishedVersionId ? progress.progressBasisPoints : 0,
      watermark,
      expiresAt: session.expiresAt.toISOString(),
      securityNotice: 'FOLIO uses access controls and visible watermarking. Screenshots, photography and all forms of copying cannot be reliably prevented in a standard browser.',
    };
  }

  async getAsset(userId: string, authSessionId: string, readerSessionId: string, rawToken: string | undefined, sequence: number) {
    const session = await this.authoriseReaderSession(userId, authSessionId, readerSessionId, rawToken);
    if (!Number.isInteger(sequence) || sequence < 1 || sequence > 10000) throw new NotFoundException('Reading section not found.');
    const asset = await this.prisma.publicationAsset.findFirst({
      where: { publicationVersionId: session.publicationVersionId, sequence },
      select: { storageKey: true, mimeType: true, title: true, sequence: true, checksumSha256: true },
    });
    if (!asset || !['image/png', 'text/plain'].includes(asset.mimeType)) throw new NotFoundException('Reading section not found.');
    const body = await this.storage.getReaderAsset(asset.storageKey);
    const actualChecksum = createHash('sha256').update(body).digest('hex');
    if (actualChecksum !== asset.checksumSha256) throw new ConflictException('The protected reading asset failed its integrity check.');
    return { body, mimeType: asset.mimeType, title: asset.title, sequence: asset.sequence, checksum: asset.checksumSha256 };
  }

  async updateProgress(userId: string, authSessionId: string, sessionId: string, token: string | undefined, dto: UpdateReadingProgressDto) {
    const session = await this.authoriseReaderSession(userId, authSessionId, sessionId, token);
    const assetCount = await this.prisma.publicationAsset.count({ where: { publicationVersionId: session.publicationVersionId } });
    if (dto.assetSequence > assetCount) throw new NotFoundException('Reading section not found.');
    return this.prisma.readingProgress.upsert({
      where: { userId_publicationId: { userId, publicationId: session.publicationId } },
      create: {
        userId, publicationId: session.publicationId, publicationVersionId: session.publicationVersionId,
        currentAssetSequence: dto.assetSequence, progressBasisPoints: dto.progressBasisPoints, lastReadAt: new Date(),
      },
      update: { publicationVersionId: session.publicationVersionId, currentAssetSequence: dto.assetSequence, progressBasisPoints: dto.progressBasisPoints, lastReadAt: new Date() },
      select: { currentAssetSequence: true, progressBasisPoints: true, lastReadAt: true },
    });
  }

  async getAnnotations(userId: string, authSessionId: string, sessionId: string, token: string | undefined) {
    const session = await this.authoriseReaderSession(userId, authSessionId, sessionId, token);
    const where = { userId, publicationId: session.publicationId, publicationVersionId: session.publicationVersionId };
    const [bookmarks, highlights, notes] = await Promise.all([
      this.prisma.bookmark.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.highlight.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.readingNote.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 200 }),
    ]);
    return { bookmarks, highlights, notes };
  }

  async createBookmark(userId: string, authSessionId: string, sessionId: string, token: string | undefined, dto: CreateBookmarkDto) {
    const session = await this.authoriseReaderSession(userId, authSessionId, sessionId, token);
    await this.assertAssetExists(session.publicationVersionId, dto.assetSequence);
    return this.prisma.bookmark.create({
      data: { userId, publicationId: session.publicationId, publicationVersionId: session.publicationVersionId, assetSequence: dto.assetSequence, label: dto.label?.trim() || null },
      select: { id: true, assetSequence: true, label: true, createdAt: true },
    });
  }

  async createHighlight(userId: string, authSessionId: string, sessionId: string, token: string | undefined, dto: CreateHighlightDto) {
    const session = await this.authoriseReaderSession(userId, authSessionId, sessionId, token);
    const sourceAsset = await this.assertAssetExists(session.publicationVersionId, dto.assetSequence);
    if (sourceAsset.kind !== 'EPUB_CHAPTER') throw new ConflictException('Text highlighting is available only for EPUB chapters.');
    if (dto.endOffset <= dto.startOffset || dto.endOffset - dto.startOffset !== dto.selectedText.length
      || dto.selectedText.trim().length < 1 || dto.selectedText !== dto.selectedText.trim()) {
      throw new ConflictException('The selected reading passage is invalid.');
    }
    const chapter = await this.storage.getReaderAsset(sourceAsset.storageKey);
    const chapterText = chapter.toString('utf8');
    if (chapterText.slice(dto.startOffset, dto.endOffset) !== dto.selectedText) throw new ConflictException('The selected passage does not match the authorised chapter text.');
    return this.prisma.highlight.create({
      data: {
        userId, publicationId: session.publicationId, publicationVersionId: session.publicationVersionId, assetSequence: dto.assetSequence,
        startOffset: dto.startOffset, endOffset: dto.endOffset, selectedText: dto.selectedText.trim(), color: dto.color ?? '#f3d6a5',
      },
      select: { id: true, assetSequence: true, startOffset: true, endOffset: true, selectedText: true, color: true, createdAt: true },
    });
  }

  async createNote(userId: string, authSessionId: string, sessionId: string, token: string | undefined, dto: CreateReadingNoteDto) {
    const session = await this.authoriseReaderSession(userId, authSessionId, sessionId, token);
    await this.assertAssetExists(session.publicationVersionId, dto.assetSequence);
    const content = dto.content.trim();
    if (!content) throw new ConflictException('A note cannot be empty.');
    return this.prisma.readingNote.create({
      data: { userId, publicationId: session.publicationId, publicationVersionId: session.publicationVersionId, assetSequence: dto.assetSequence, content },
      select: { id: true, assetSequence: true, content: true, createdAt: true, updatedAt: true },
    });
  }

  async revokeSession(userId: string, authSessionId: string, sessionId: string) {
    const changed = await this.prisma.readingSession.updateMany({
      where: { id: sessionId, userId, authSessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!changed.count) throw new NotFoundException('Active reading session not found.');
    return { revoked: true };
  }

  private async authoriseReaderSession(userId: string, authSessionId: string, sessionId: string, rawToken?: string) {
    if (!rawToken || rawToken.length > 128 || !authSessionId) throw new UnauthorizedException('A valid reader session is required.');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const session = await this.prisma.readingSession.findFirst({
      where: { id: sessionId, userId, authSessionId, tokenHash, revokedAt: null, expiresAt: { gt: now } },
      include: {
        user: { select: { status: true, profile: { select: { displayName: true } } } },
        authSession: { select: { revokedAt: true, expiresAt: true } },
        publication: {
          include: {
            creator: { select: { status: true } },
            publishedVersion: { include: { originalFile: { select: { status: true } } } },
            publishedLicence: { include: { rights: { select: { rightType: true, allowed: true } } } },
            entitlements: { where: { userId, status: 'ACTIVE', revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, take: 1, select: { id: true } },
          },
        },
      },
    });
    if (!session) throw new UnauthorizedException('Reader session expired or revoked. Start reading again.');
    if (session.user.status !== 'ACTIVE' || session.authSession.revokedAt || session.authSession.expiresAt <= now) {
      throw new UnauthorizedException('Your account session is no longer active.');
    }
    if (!session.publication.entitlements.length) throw new ForbiddenException('Your reading entitlement is no longer active.');
    if (session.publication.creator.status !== 'ACTIVE' || session.publication.status !== 'PUBLISHED'
      || session.publication.publishedVersionId !== session.publicationVersionId
      || session.publication.publishedLicenceId !== session.publicationLicenceId
      || !session.publication.publishedVersion
      || session.publication.publishedVersion.originalFile.status !== 'CLEAN') {
      throw new ForbiddenException('The publication is no longer available for protected reading.');
    }
    this.assertCurrentPublicationAccess(session.publication, now);
    const absoluteExpiry = session.createdAt.getTime() + READER_ABSOLUTE_MS;
    if (now.getTime() >= absoluteExpiry) throw new UnauthorizedException('The maximum reader session duration has been reached. Start a new session.');
    const nextExpiry = new Date(Math.min(now.getTime() + READER_IDLE_MS, absoluteExpiry));
    await this.prisma.readingSession.update({
      where: { id: session.id },
      data: { lastActivityAt: now, expiresAt: nextExpiry },
    });
    return session;
  }

  private assertCurrentPublicationAccess(publication: any, now: Date): void {
    const licence = publication.publishedLicence;
    if (publication.status !== 'PUBLISHED' || !publication.publishedVersion || !licence
      || licence.status !== 'APPROVED' || licence.territoryMode !== 'WORLDWIDE'
      || (licence.validFrom && licence.validFrom > now) || (licence.expiresAt && licence.expiresAt <= now)
      || !licence.rights.some((right: { rightType: string; allowed: boolean }) => right.rightType === 'ONLINE_READING' && right.allowed)) {
      throw new ForbiddenException('This publication does not have a current worldwide online-reading licence.');
    }
    if (publication.priceMinor !== null && publication.priceMinor > 0n
      && !licence.rights.some((right: { rightType: string; allowed: boolean }) => right.rightType === 'COMMERCIAL_DISTRIBUTION' && right.allowed)) {
      throw new ForbiddenException('The publication licence does not permit commercial distribution.');
    }
  }

  private async getAssetKind(versionId: string): Promise<'PDF_PAGE' | 'EPUB_CHAPTER' | null> {
    const asset = await this.prisma.publicationAsset.findFirst({ where: { publicationVersionId: versionId }, orderBy: { sequence: 'asc' }, select: { kind: true } });
    return asset?.kind ?? null;
  }

  private async assertAssetExists(versionId: string, sequence: number) {
    const found = await this.prisma.publicationAsset.findFirst({ where: { publicationVersionId: versionId, sequence }, select: { id: true, kind: true, storageKey: true } });
    if (!found) throw new NotFoundException('Reading section not found.');
    return found;
  }
}
