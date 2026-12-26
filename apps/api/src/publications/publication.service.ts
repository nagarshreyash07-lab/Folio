import {
  BadRequestException, ConflictException, ForbiddenException, Injectable,
  InternalServerErrorException, Logger, NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { basename, extname, win32 } from 'node:path';
import { PrismaService } from '../database/prisma.service';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { ClamAvScannerService } from '../manuscripts/clamav-scanner.service';
import { UpdatePublicationDto } from './dto/update-publication.dto';
import { CatalogueQueryDto } from './dto/catalogue-query.dto';
import { PublisherProfileDto } from './dto/publisher-profile.dto';

const MAX_COVER_BYTES = 5 * 1024 * 1024;
const PUBLICATION_SELECT = {
  id: true, slug: true, title: true, subtitle: true, description: true, language: true,
  isbn: true, edition: true, publicationDate: true, priceMinor: true, currency: true,
  publishedAt: true, isFeatured: true, coverMimeType: true,
  creator: { select: { id: true, profile: { select: { displayName: true, biography: true } } } },
  publisherProfile: { select: { id: true, name: true, slug: true, verifiedAt: true } },
  categories: { select: { category: { select: { name: true, slug: true } } } },
  tags: { select: { tag: { select: { name: true, slug: true } } } },
} satisfies Prisma.PublicationSelect;

@Injectable()
export class PublicationService {
  private readonly logger = new Logger(PublicationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: PrivateObjectStorageService,
    private readonly scanner: ClamAvScannerService,
  ) {
    if (process.env.NODE_ENV === 'production' && !process.env.CLAMAV_HOST) {
      throw new Error('CLAMAV_HOST is required in production; cover uploads must not bypass malware scanning.');
    }
  }

  async listMine(userId: string) {
    const items = await this.prisma.publication.findMany({
      where: { creatorId: userId }, orderBy: { updatedAt: 'desc' }, take: 100,
      select: {
        id: true, slug: true, title: true, subtitle: true, status: true, language: true,
        isbn: true, edition: true, publicationDate: true, priceMinor: true, currency: true,
        isFeatured: true, publishedAt: true, coverMimeType: true, updatedAt: true,
        categories: { select: { category: { select: { name: true, slug: true } } } },
        tags: { select: { tag: { select: { name: true, slug: true } } } },
        versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, versionNumber: true, originalFile: { select: { status: true } } } },
        licences: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, status: true, versionNumber: true, expiresAt: true } },
      },
    });
    return items.map((item) => ({
      ...item,
      priceMinor: item.priceMinor?.toString() ?? null,
      coverUrl: item.coverMimeType ? `/api/v1/publications/${item.id}/cover` : null,
    }));
  }

  async updateMine(userId: string, publicationId: string, dto: UpdatePublicationDto) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.publication.findFirst({
        where: { id: publicationId, creatorId: userId, status: { in: ['DRAFT', 'REJECTED'] } },
        select: { id: true, title: true, slug: true, currency: true, priceMinor: true },
      });
      if (!existing) throw new NotFoundException('An editable draft or rejected publication owned by your account was not found.');

      let publisherProfileId: string | null | undefined;
      if (dto.publisherProfileId !== undefined) {
        publisherProfileId = dto.publisherProfileId;
        if (publisherProfileId) {
          const publisher = await tx.publisherProfile.findFirst({ where: { id: publisherProfileId, userId, verifiedAt: { not: null } }, select: { id: true } });
          if (!publisher) throw new BadRequestException('Only your verified publisher profile can be attached to this publication.');
        }
      }

      const categories = dto.categorySlugs === undefined ? undefined : await tx.category.findMany({
        where: { slug: { in: [...new Set(dto.categorySlugs)] }, isActive: true }, select: { id: true, slug: true },
      });
      if (categories && categories.length !== new Set(dto.categorySlugs).size) {
        throw new BadRequestException('One or more selected categories are unavailable. Refresh the category list.');
      }

      let tagIds: string[] | undefined;
      if (dto.tags !== undefined) {
        const normalizedTags = [...new Set(dto.tags.map((tag) => tag.trim().replace(/\s+/g, ' ')).filter(Boolean))];
        if (normalizedTags.some((tag) => tag.length < 2)) throw new BadRequestException('Tags must contain at least two characters.');
        tagIds = [];
        for (const name of normalizedTags) {
          const slug = `${this.slugify(name) || 'tag'}-${createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 8)}`;
          const tag = await tx.tag.upsert({ where: { slug }, create: { name, slug }, update: {} , select: { id: true } });
          tagIds.push(tag.id);
        }
      }

      const nextTitle = dto.title?.trim() ?? existing.title;
      if (nextTitle.length < 2 || nextTitle.length > 200) throw new BadRequestException('Publication title must contain between 2 and 200 characters after trimming.');
      const slug = !existing.slug || dto.title !== undefined
        ? `${this.slugify(nextTitle) || 'publication'}-${existing.id.slice(0, 8)}`
        : existing.slug;
      const priceMinor = dto.priceMinor === undefined ? undefined : BigInt(dto.priceMinor);
      const effectivePrice = priceMinor ?? existing.priceMinor;
      const effectiveCurrency = dto.currency ?? existing.currency;
      if (effectivePrice !== null && effectivePrice > 0n && !effectiveCurrency) {
        throw new BadRequestException('A three-letter currency code is required for paid publications.');
      }

      const updated = await tx.publication.update({
        where: { id: publicationId },
        data: {
          ...(dto.title !== undefined ? { title: nextTitle } : {}),
          ...(dto.subtitle !== undefined ? { subtitle: dto.subtitle.trim() || null } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
          ...(dto.language !== undefined ? { language: dto.language } : {}),
          ...(dto.isbn !== undefined ? { isbn: dto.isbn.replace(/-/g, '') } : {}),
          ...(dto.edition !== undefined ? { edition: dto.edition.trim() || null } : {}),
          ...(dto.publicationDate !== undefined ? { publicationDate: new Date(dto.publicationDate) } : {}),
          ...(priceMinor !== undefined ? { priceMinor } : {}),
          ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
          ...(dto.title !== undefined || !existing.slug ? { slug } : {}),
          ...(publisherProfileId !== undefined ? { publisherProfileId } : {}),
        },
        select: { id: true, title: true, slug: true, status: true, updatedAt: true },
      });

      if (categories) {
        await tx.publicationCategory.deleteMany({ where: { publicationId } });
        if (categories.length) await tx.publicationCategory.createMany({ data: categories.map((category) => ({ publicationId, categoryId: category.id })) });
      }
      if (tagIds) {
        await tx.publicationTag.deleteMany({ where: { publicationId } });
        if (tagIds.length) await tx.publicationTag.createMany({ data: tagIds.map((tagId) => ({ publicationId, tagId })) });
      }
      await this.writeAudit(tx, userId, 'PUBLICATION_METADATA_UPDATED', 'Publication', publicationId, {
        fields: Object.keys(dto), slug: updated.slug,
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async uploadCover(userId: string, publicationId: string, file?: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a PNG, JPEG or WebP cover image.');
    if (file.size > MAX_COVER_BYTES || file.buffer.byteLength > MAX_COVER_BYTES) throw new BadRequestException('Cover images must be 5 MB or smaller.');
    const detected = this.detectCover(file.buffer, file.originalname);
    const owned = await this.prisma.publication.findFirst({
      where: { id: publicationId, creatorId: userId, status: { in: ['DRAFT', 'REJECTED'] } },
      select: { id: true, coverStorageKey: true },
    });
    if (!owned) throw new NotFoundException('Editable publication not found.');

    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const quarantineKey = `quarantine/${randomUUID()}.cover`;
    const coverKey = `covers/${randomUUID()}.${detected.extension}`;
    await this.storage.putQuarantinedObject(quarantineKey, file.buffer, checksum);
    try {
      const scan = await this.scanner.scan(file.buffer);
      if (scan !== 'CLEAN') throw new BadRequestException('The cover could not pass malware scanning and was not attached.');
      await this.storage.promoteQuarantinedObject(quarantineKey, coverKey, checksum);
      const updated = await this.prisma.$transaction(async (tx) => {
        const changed = await tx.publication.updateMany({
          where: { id: publicationId, creatorId: userId, status: { in: ['DRAFT', 'REJECTED'] } },
          data: { coverStorageKey: coverKey, coverMimeType: detected.mime, coverChecksumSha256: checksum },
        });
        if (changed.count !== 1) throw new ConflictException('The publication changed while the cover was being processed. Retry.');
        await this.writeAudit(tx, userId, 'PUBLICATION_COVER_UPDATED', 'Publication', publicationId, { checksum, mime: detected.mime });
        return tx.publication.findUnique({ where: { id: publicationId }, select: { id: true, title: true, coverMimeType: true, updatedAt: true } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (owned.coverStorageKey) {
        try { await this.storage.deleteObject(owned.coverStorageKey); }
        catch (error) { this.logger.error(`Unable to remove replaced cover object: ${(error as Error).message}`); }
      }
      return { ...updated, message: 'Cover uploaded and malware-scanned. It will appear publicly only after the publication is published.' };
    } catch (error) {
      for (const key of [quarantineKey, coverKey]) {
        try { await this.storage.deleteObject(key); } catch { /* best-effort cleanup */ }
      }
      if (error instanceof BadRequestException || error instanceof ConflictException) throw error;
      this.logger.error(`Cover processing failed for publication ${publicationId}: ${(error as Error).message}`);
      throw new InternalServerErrorException('The cover could not be processed. No cover was attached.');
    }
  }

  async listReadyToPublish() {
    return this.prisma.publication.findMany({
      where: { status: 'APPROVED' }, orderBy: { updatedAt: 'asc' }, take: 100,
      select: { id: true, title: true, creator: { select: { email: true } } },
    });
  }

  async publish(actorId: string, publicationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const publication = await tx.publication.findFirst({
        where: { id: publicationId, status: 'APPROVED' },
        select: {
          id: true, creatorId: true, title: true, priceMinor: true, currency: true,
          versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, originalFile: { select: { status: true } } } },
        },
      });
      if (!publication) throw new NotFoundException('No approved publication was found.');
      if (publication.creatorId === actorId) throw new ForbiddenException('Conflict of interest: you cannot publish your own book.');
      const version = publication.versions[0];
      if (!version || version.originalFile.status !== 'CLEAN') throw new ConflictException('The current manuscript version is not clean and cannot be published.');
      if (publication.priceMinor === null) throw new BadRequestException('Set an explicit price before publishing. Use zero for a free publication.');
      if (publication.priceMinor > 0n && !/^[A-Z]{3}$/.test(publication.currency ?? '')) {
        throw new BadRequestException('Set a valid three-letter currency code before publishing a paid publication.');
      }

      const now = new Date();
      const licence = await tx.licenceRecord.findFirst({
        where: {
          publicationId, publicationVersionId: version.id, status: 'APPROVED', territoryMode: 'WORLDWIDE',
          AND: [
            { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          ],
        },
        include: { rights: true },
        orderBy: { versionNumber: 'desc' },
      });
      if (!licence) throw new ForbiddenException('A current, effective, worldwide approved licence for this exact manuscript version is required.');
      const rights = new Map(licence.rights.map((right) => [right.rightType, right.allowed]));
      if (rights.get('ONLINE_READING') !== true) throw new ForbiddenException('The approved licence does not permit online reading.');
      if (publication.priceMinor !== null && publication.priceMinor > 0n && rights.get('COMMERCIAL_DISTRIBUTION') !== true) {
        throw new ForbiddenException('The approved licence does not permit commercial distribution.');
      }

      const changed = await tx.publication.updateMany({
        where: { id: publicationId, status: 'APPROVED' },
        data: {
          status: 'PUBLISHED', publishedAt: now,
          publishedVersionId: version.id, publishedLicenceId: licence.id,
        },
      });
      if (changed.count !== 1) throw new ConflictException('The publication changed before publishing could complete. Refresh and retry.');
      await tx.readerAssetJob.upsert({
        where: { publicationVersionId: version.id },
        create: { publicationId, publicationVersionId: version.id },
        update: { status: 'QUEUED', attempts: 0, lockedAt: null, lastError: null },
      });
      await this.writeAudit(tx, actorId, 'PUBLICATION_PUBLISHED', 'Publication', publicationId, { versionId: version.id, licenceId: licence.id, readerAssetJobQueued: true });
      return { id: publicationId, title: publication.title, status: 'PUBLISHED', publishedAt: now.toISOString(), message: 'Publication is now listed in the public catalogue.' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listCategories() {
    return this.prisma.category.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { name: true, slug: true, description: true } });
  }

  async listPublic(query: CatalogueQueryDto, extra: Prisma.PublicationWhereInput = {}) {
    const where = this.publicWhere(new Date());
    const and: Prisma.PublicationWhereInput[] = [where, extra];
    if (query.q?.trim()) {
      const term = query.q.trim();
      and.push({ OR: [
        { title: { contains: term, mode: 'insensitive' } },
        { subtitle: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { creator: { is: { profile: { is: { displayName: { contains: term, mode: 'insensitive' } } } } } },
        { tags: { some: { tag: { is: { name: { contains: term, mode: 'insensitive' } } } } } },
      ] });
    }
    if (query.category) and.push({ categories: { some: { category: { is: { slug: query.category, isActive: true } } } } });
    if (query.language) and.push({ language: query.language });

    const orderBy: Prisma.PublicationOrderByWithRelationInput[] = query.sort === 'title'
      ? [{ title: 'asc' }]
      : query.sort === 'featured'
        ? [{ isFeatured: 'desc' }, { publishedAt: 'desc' }]
        : [{ publishedAt: 'desc' }];
    const [total, publications] = await Promise.all([
      this.prisma.publication.count({ where: { AND: and } }),
      this.prisma.publication.findMany({
        where: { AND: and }, orderBy,
        skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        select: PUBLICATION_SELECT,
      }),
    ]);
    return {
      items: publications.map((publication) => this.publicCard(publication)),
      page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize),
    };
  }

  async getPublicPublication(slug: string) {
    const publication = await this.prisma.publication.findFirst({
      where: { AND: [this.publicWhere(new Date()), { slug }] },
      select: {
        ...PUBLICATION_SELECT,
        publishedVersion: { select: { versionNumber: true } },
      },
    });
    if (!publication) throw new NotFoundException('Publication not found.');
    return {
      ...this.publicCard(publication),
      description: publication.description,
      publishedVersion: publication.publishedVersion?.versionNumber ?? null,
    };
  }

  async getAuthorPage(authorId: string) {
    const author = await this.prisma.user.findFirst({
      where: { id: authorId, status: 'ACTIVE', publications: { some: this.publicWhere(new Date()) } },
      select: { id: true, profile: { select: { displayName: true, biography: true, avatarKey: true } } },
    });
    if (!author) throw new NotFoundException('Author profile not found.');
    const publications = await this.listPublic({ page: 1, pageSize: 48, sort: 'recent' }, { creatorId: authorId });
    return { author: { id: author.id, displayName: author.profile?.displayName ?? 'FOLIO Author', biography: author.profile?.biography ?? null }, ...publications };
  }

  async getPublisherPage(slug: string) {
    const publisher = await this.prisma.publisherProfile.findFirst({
      where: { slug, verifiedAt: { not: null }, user: { is: { status: 'ACTIVE' } }, publications: { some: this.publicWhere(new Date()) } },
      select: { id: true, name: true, slug: true, description: true, website: true, verifiedAt: true },
    });
    if (!publisher) throw new NotFoundException('Publisher profile not found.');
    const publications = await this.listPublic({ page: 1, pageSize: 48, sort: 'recent' }, { publisherProfileId: publisher.id });
    return { publisher, ...publications };
  }

  async getPublicCover(slug: string) {
    const publication = await this.prisma.publication.findFirst({
      where: { AND: [this.publicWhere(new Date()), { slug }] },
      select: { coverStorageKey: true, coverMimeType: true, coverChecksumSha256: true, updatedAt: true },
    });
    if (!publication?.coverStorageKey || !publication.coverMimeType) throw new NotFoundException('Publication cover not found.');
    const buffer = await this.storage.getProtectedObject(publication.coverStorageKey);
    return { buffer, mime: publication.coverMimeType, checksum: publication.coverChecksumSha256, updatedAt: publication.updatedAt };
  }

  async getMyCover(userId: string, publicationId: string) {
    const publication = await this.prisma.publication.findFirst({
      where: { id: publicationId, creatorId: userId },
      select: { coverStorageKey: true, coverMimeType: true, coverChecksumSha256: true, updatedAt: true },
    });
    if (!publication?.coverStorageKey || !publication.coverMimeType) throw new NotFoundException('Cover not found.');
    const buffer = await this.storage.getProtectedObject(publication.coverStorageKey);
    return { buffer, mime: publication.coverMimeType, checksum: publication.coverChecksumSha256, updatedAt: publication.updatedAt };
  }

  async getMyPublisherProfile(userId: string) {
    const profile = await this.prisma.publisherProfile.findUnique({
      where: { userId },
      select: { id: true, name: true, slug: true, description: true, website: true, verifiedAt: true, updatedAt: true },
    });
    return profile;
  }

  async upsertPublisherProfile(userId: string, dto: PublisherProfileDto) {
    const slug = dto.slug.toLowerCase();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const safeName = dto.name.trim();
        if (safeName.length < 2 || safeName.length > 160) throw new BadRequestException('Publisher name must contain between 2 and 160 non-space characters.');
        const profile = await tx.publisherProfile.upsert({
          where: { userId },
          create: { userId, name: safeName, slug, description: dto.description?.trim() || null, website: dto.website?.trim() || null },
          update: { name: safeName, slug, description: dto.description?.trim() || null, website: dto.website?.trim() || null },
          select: { id: true, name: true, slug: true, description: true, website: true, verifiedAt: true },
        });
        await this.writeAudit(tx, userId, 'PUBLISHER_PROFILE_SAVED', 'PublisherProfile', profile.id, { slug: profile.slug });
        return profile;
      });
    } catch (error) {
      if (error instanceof ConflictException || error instanceof BadRequestException) throw error;
      if ((error as { code?: string })?.code === 'P2002') throw new ConflictException('That publisher URL is already in use. Choose another slug.');
      throw error;
    }
  }

  async verifyPublisherProfile(actorId: string, profileId: string, verified: boolean) {
    const profile = await this.prisma.$transaction(async (tx) => {
      const current = await tx.publisherProfile.findUnique({ where: { id: profileId }, select: { id: true, name: true } });
      if (!current) throw new NotFoundException('Publisher profile not found.');
      const updated = await tx.publisherProfile.update({ where: { id: profileId }, data: { verifiedAt: verified ? new Date() : null }, select: { id: true, name: true, slug: true, verifiedAt: true } });
      if (!verified) await tx.publication.updateMany({ where: { publisherProfileId: profileId, status: 'PUBLISHED' }, data: { status: 'SUSPENDED', isFeatured: false } });
      await this.writeAudit(tx, actorId, verified ? 'PUBLISHER_PROFILE_VERIFIED' : 'PUBLISHER_PROFILE_UNVERIFIED', 'PublisherProfile', profileId, {});
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return profile;
  }

  async setFeatured(actorId: string, publicationId: string, featured: boolean) {
    return this.prisma.$transaction(async (tx) => {
      if (featured) {
        const eligible = await tx.publication.findFirst({ where: { AND: [this.publicWhere(new Date()), { id: publicationId }] }, select: { id: true } });
        if (!eligible) throw new ConflictException('Only currently eligible published publications can be featured.');
      }
      const result = await tx.publication.updateMany({
        where: { id: publicationId, status: featured ? 'PUBLISHED' : { in: ['PUBLISHED', 'SUSPENDED', 'ARCHIVED'] } },
        data: { isFeatured: featured, featuredAt: featured ? new Date() : null },
      });
      if (result.count !== 1) throw new NotFoundException('Publication not found or not eligible for featuring.');
      await this.writeAudit(tx, actorId, featured ? 'PUBLICATION_FEATURED' : 'PUBLICATION_UNFEATURED', 'Publication', publicationId, {});
      return { id: publicationId, featured };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private publicWhere(now: Date): Prisma.PublicationWhereInput {
    return {
      status: 'PUBLISHED',
      priceMinor: { not: null },
      publishedVersion: { is: { originalFile: { is: { status: 'CLEAN' } } } },
      publishedLicence: { is: {
        status: 'APPROVED', territoryMode: 'WORLDWIDE',
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          { rights: { some: { rightType: 'ONLINE_READING', allowed: true } } },
        ],
      } },
      creator: { is: { status: 'ACTIVE' } },
      OR: [
        { publisherProfileId: null },
        { publisherProfile: { is: { verifiedAt: { not: null }, user: { is: { status: 'ACTIVE' } } } } },
      ],
      AND: [{ OR: [
        { priceMinor: 0n },
        { publishedLicence: { is: { rights: { some: { rightType: 'COMMERCIAL_DISTRIBUTION', allowed: true } } } } },
      ] }],
    };
  }

  private publicCard(publication: any) {
    return {
      id: publication.id,
      slug: publication.slug,
      title: publication.title,
      subtitle: publication.subtitle,
      description: publication.description ?? undefined,
      language: publication.language,
      isbn: publication.isbn,
      edition: publication.edition,
      publicationDate: publication.publicationDate,
      priceMinor: publication.priceMinor?.toString() ?? null,
      currency: publication.currency,
      publishedAt: publication.publishedAt,
      featured: publication.isFeatured,
      coverUrl: publication.coverMimeType && publication.slug ? `/api/v1/catalogue/${publication.slug}/cover` : null,
      author: publication.creator ? {
        id: publication.creator.id,
        displayName: publication.creator.profile?.displayName ?? 'FOLIO Author',
      } : null,
      publisher: publication.publisherProfile?.verifiedAt ? {
        name: publication.publisherProfile.name,
        slug: publication.publisherProfile.slug,
      } : null,
      categories: publication.categories?.map((item: any) => item.category) ?? [],
      tags: publication.tags?.map((item: any) => item.tag) ?? [],
    };
  }

  private detectCover(buffer: Buffer, filename: string): { mime: string; extension: string } {
    const ext = extname(win32.basename(basename(filename || 'cover'))).toLowerCase();
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      if (ext !== '.png') throw new BadRequestException('Cover file extension does not match its PNG contents.');
      return { mime: 'image/png', extension: 'png' };
    }
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      if (ext !== '.jpg' && ext !== '.jpeg') throw new BadRequestException('Cover file extension does not match its JPEG contents.');
      return { mime: 'image/jpeg', extension: 'jpg' };
    }
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
      if (ext !== '.webp') throw new BadRequestException('Cover file extension does not match its WebP contents.');
      return { mime: 'image/webp', extension: 'webp' };
    }
    throw new BadRequestException('Only genuine PNG, JPEG and WebP images are supported. SVG files are not accepted.');
  }

  private slugify(value: string): string {
    return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
  }

  private async writeAudit(
    tx: Prisma.TransactionClient, actorUserId: string, action: string,
    resourceType: string, resourceId: string, metadata: Prisma.InputJsonValue,
  ): Promise<void> {
    await tx.$queryRaw`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(905032851)
  )
  SELECT 1::int AS locked FROM lock_result
`;
    const previous = await tx.auditLog.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { entryHash: true } });
    const event = { actorUserId, action, resourceType, resourceId, metadata, at: new Date().toISOString() };
    const entryHash = createHash('sha256').update(`${previous?.entryHash ?? ''}\n${JSON.stringify(event)}`).digest('hex');
    await tx.auditLog.create({ data: { actorUserId, action, resourceType, resourceId, metadata, previousHash: previous?.entryHash ?? null, entryHash } });
  }
}
