import {
  BadRequestException, ConflictException, ForbiddenException, Injectable,
  InternalServerErrorException, Logger, NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { basename, extname, win32 } from 'node:path';
import {
  DocumentStatus, LicenceEvidenceType, LicenceReviewDecision, LicenceRightType,
  LicenceStatus, Prisma, TerritoryMode,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { ClamAvScannerService } from '../manuscripts/clamav-scanner.service';
import { CreateLicenceApplicationDto } from './dto/create-licence-application.dto';
import { ReviewLicenceDto } from './dto/review-licence.dto';
import { RevokeLicenceDto } from './dto/revoke-licence.dto';

const MAX_EVIDENCE_BYTES = 20 * 1024 * 1024;
const REQUIRED_RIGHTS = Object.values(LicenceRightType);
const PRIVILEGED_REVIEW_ROLES = ['REVIEWER', 'ADMINISTRATOR', 'SUPER_ADMINISTRATOR'];
const ADMIN_ROLES = ['ADMINISTRATOR', 'SUPER_ADMINISTRATOR'];

type EvidenceMime = 'application/pdf' | 'image/png' | 'image/jpeg';

@Injectable()
export class LicenceService {
  private readonly logger = new Logger(LicenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: PrivateObjectStorageService,
    private readonly scanner: ClamAvScannerService,
  ) {}

  async createDraft(userId: string, publicationId: string, dto: CreateLicenceApplicationDto) {
    this.validateDeclaration(dto);
    return this.prisma.$transaction(async (tx) => {
      const publication = await tx.publication.findFirst({
        where: { id: publicationId, creatorId: userId, status: { in: ['DRAFT', 'REJECTED'] } },
        select: {
          id: true, title: true, creatorId: true, priceMinor: true,
          versions: {
            orderBy: { versionNumber: 'desc' }, take: 1,
            select: { id: true, versionNumber: true, originalFile: { select: { status: true } } },
          },
        },
      });
      if (!publication) throw new NotFoundException('An editable manuscript owned by your account was not found.');
      this.validateStoredRights(dto.rights, publication.priceMinor);
      const currentVersion = publication.versions[0];
      if (!currentVersion || currentVersion.originalFile.status !== DocumentStatus.CLEAN) {
        throw new ConflictException('The current manuscript version must pass malware scanning before rights review can begin.');
      }

      const latestLicence = await tx.licenceRecord.findFirst({ where: { publicationId }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true, status: true } });
      if (latestLicence && ['DRAFT', 'PENDING', 'UNDER_REVIEW', 'APPROVED', 'SUSPENDED'].includes(latestLicence.status)) {
        throw new ConflictException('This manuscript already has an active licence application or an approved licence.');
      }

      const licence = await tx.licenceRecord.create({
        data: {
          publicationId,
          publicationVersionId: currentVersion.id,
          rightsHolderId: userId,
          status: LicenceStatus.DRAFT,
          versionNumber: (latestLicence?.versionNumber ?? 0) + 1,
          licenceType: dto.licenceType.trim(),
          rightsHolderName: dto.rightsHolderName.trim(),
          ownershipBasis: dto.ownershipBasis.trim(),
          sourceReference: dto.sourceReference?.trim() || null,
          territoryMode: dto.territoryMode,
          territories: dto.territoryMode === TerritoryMode.SPECIFIC_COUNTRIES ? dto.territories : [],
          validFrom: dto.validFrom ? new Date(dto.validFrom) : new Date(),
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
          rights: { create: this.rightRows(dto.rights) },
        },
        select: { id: true, publicationId: true, versionNumber: true, status: true, createdAt: true },
      });
      await this.writeAudit(tx, userId, 'LICENCE_DRAFT_CREATED', 'LicenceRecord', licence.id, { publicationId, publicationVersionId: currentVersion.id, versionNumber: licence.versionNumber });
      return licence;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async updateDraft(userId: string, licenceId: string, dto: CreateLicenceApplicationDto) {
    this.validateDeclaration(dto);
    return this.prisma.$transaction(async (tx) => {
      const licence = await tx.licenceRecord.findFirst({ where: { id: licenceId, rightsHolderId: userId, status: LicenceStatus.DRAFT }, select: { id: true, publicationId: true, publicationVersionId: true, publication: { select: { priceMinor: true } } } });
      if (!licence) throw new NotFoundException('Editable licence application not found.');
      const currentVersion = await tx.publicationVersion.findFirst({
        where: { publicationId: licence.publicationId }, orderBy: { versionNumber: 'desc' },
        select: { id: true, originalFile: { select: { status: true } } },
      });
      this.validateStoredRights(dto.rights, licence.publication.priceMinor);
      if (!currentVersion || currentVersion.id !== licence.publicationVersionId || currentVersion.originalFile.status !== DocumentStatus.CLEAN) {
        throw new ConflictException('The manuscript changed or is no longer clean. Create a new application for the current version.');
      }
      await tx.licenceRight.deleteMany({ where: { licenceId } });
      const updated = await tx.licenceRecord.update({
        where: { id: licenceId },
        data: {
          licenceType: dto.licenceType.trim(), rightsHolderName: dto.rightsHolderName.trim(), ownershipBasis: dto.ownershipBasis.trim(),
          sourceReference: dto.sourceReference?.trim() || null, territoryMode: dto.territoryMode,
          territories: dto.territoryMode === TerritoryMode.SPECIFIC_COUNTRIES ? dto.territories : [],
          validFrom: dto.validFrom ? new Date(dto.validFrom) : new Date(), expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
          rights: { create: this.rightRows(dto.rights) },
        },
        select: { id: true, status: true, updatedAt: true },
      });
      await this.writeAudit(tx, userId, 'LICENCE_DRAFT_UPDATED', 'LicenceRecord', licenceId, { publicationId: licence.publicationId });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async uploadEvidence(userId: string, licenceId: string, documentType: LicenceEvidenceType, file?: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a PDF, PNG or JPEG evidence file.');
    if (file.size > MAX_EVIDENCE_BYTES || file.buffer.byteLength > MAX_EVIDENCE_BYTES) throw new BadRequestException('Evidence files must be 20 MB or smaller.');
    const licence = await this.prisma.licenceRecord.findFirst({ where: { id: licenceId, rightsHolderId: userId, status: LicenceStatus.DRAFT }, select: { id: true } });
    if (!licence) throw new NotFoundException('Editable licence application not found.');

    const detectedMime = this.detectEvidenceMime(file.buffer, file.originalname);
    const originalName = this.safeFilename(file.originalname);
    const checksumSha256 = createHash('sha256').update(file.buffer).digest('hex');
    const extension = detectedMime === 'application/pdf' ? 'pdf' : detectedMime === 'image/png' ? 'png' : 'jpg';
    const quarantineKey = `quarantine/licence-evidence/${randomUUID()}.${extension}`;
    const cleanKey = `licence-evidence/${randomUUID()}.${extension}`;
    let storageKey = quarantineKey;
    let status: DocumentStatus = DocumentStatus.UPLOADED;
    let scanMessage: string | null = 'Evidence remains quarantined because the malware scanner is unavailable.';
    await this.storage.putQuarantinedObject(quarantineKey, file.buffer, checksumSha256);

    try {
      const scan = await this.scanner.scan(file.buffer);
      if (scan === 'CLEAN') {
        await this.storage.promoteQuarantinedObject(quarantineKey, cleanKey, checksumSha256);
        storageKey = cleanKey;
        status = DocumentStatus.CLEAN;
        scanMessage = null;
      } else if (scan === 'INFECTED') {
        status = DocumentStatus.INFECTED;
        scanMessage = 'Malware was detected. This evidence cannot be submitted for review.';
      }
    } catch (error) {
      status = DocumentStatus.FAILED;
      scanMessage = 'Evidence scanning failed. The file remains quarantined.';
      try { await this.storage.deleteObject(cleanKey); } catch (cleanupError) { this.logger.error(`Evidence destination cleanup failed for ${cleanKey}: ${(cleanupError as Error).message}`); }
      this.logger.error(`Evidence scanning failed for ${quarantineKey}: ${(error as Error).message}`);
    }

    try {
      const evidence = await this.prisma.$transaction(async (tx) => {
        const currentDraft = await tx.licenceRecord.findFirst({
          where: { id: licenceId, rightsHolderId: userId, status: LicenceStatus.DRAFT },
          select: { id: true },
        });
        if (!currentDraft) throw new ConflictException('The licence draft changed while evidence was being scanned. Start a new application if needed.');
        const created = await tx.licenceDocument.create({
          data: {
            licenceId, uploadedById: userId, storageKey, originalName, detectedMime, documentType,
            sizeBytes: BigInt(file.buffer.byteLength), checksumSha256, status,
          },
          select: { id: true, documentType: true, originalName: true, detectedMime: true, sizeBytes: true, checksumSha256: true, status: true, uploadedAt: true },
        });
        await this.writeAudit(tx, userId, 'LICENCE_EVIDENCE_UPLOADED', 'LicenceDocument', created.id, { licenceId, documentType, status, checksumSha256 });
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return { evidence: { ...evidence, sizeBytes: evidence.sizeBytes.toString() }, scanMessage };
    } catch (error) {
      for (const key of [quarantineKey, cleanKey]) {
        try { await this.storage.deleteObject(key); } catch (cleanupError) { this.logger.error(`Evidence cleanup failed for ${key}: ${(cleanupError as Error).message}`); }
      }
      if (error instanceof ConflictException) throw error;
      throw new InternalServerErrorException('Evidence could not be recorded. Please retry.');
    }
  }

  async discardDraft(userId: string, licenceId: string) {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.licenceRecord.updateMany({
        where: { id: licenceId, rightsHolderId: userId, status: LicenceStatus.DRAFT },
        data: { status: LicenceStatus.NEEDS_CHANGES, decisionReason: 'Draft withdrawn by the rights-holder.' },
      });
      if (changed.count !== 1) throw new NotFoundException('Editable licence draft not found.');
      await this.writeAudit(tx, userId, 'LICENCE_DRAFT_DISCARDED', 'LicenceRecord', licenceId, {});
      return { id: licenceId, status: LicenceStatus.NEEDS_CHANGES, message: 'Draft withdrawn. Its evidence remains private and subject to retention policy.' };
    });
  }

  async submit(userId: string, licenceId: string) {
    return this.prisma.$transaction(async (tx) => {
      const licence = await tx.licenceRecord.findFirst({
        where: { id: licenceId, rightsHolderId: userId, status: LicenceStatus.DRAFT },
        include: {
          rights: true,
          documents: { select: { id: true, status: true } },
          publication: {
            select: {
              id: true, creatorId: true, priceMinor: true,
              versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, originalFile: { select: { status: true } } } },
            },
          },
        },
      });
      if (!licence) throw new NotFoundException('Editable licence application not found.');
      const latestVersion = licence.publication.versions[0];
      if (!latestVersion || latestVersion.id !== licence.publicationVersionId || latestVersion.originalFile.status !== DocumentStatus.CLEAN) {
        throw new ConflictException('The manuscript version changed or is not clean. Start a new application for the current clean version.');
      }
      if (!licence.documents.some((document) => document.status === DocumentStatus.CLEAN)) {
        throw new BadRequestException('At least one malware-scanned, clean evidence document is required before submission.');
      }
      // Metadata is locked after submission, so a missing price could never be added later.
      if (licence.publication.priceMinor === null) throw new BadRequestException('Set a price for this book (0 for free) on its Publications page before submitting.');
      this.validateStoredRights(licence.rights, licence.publication.priceMinor);
      this.validateValidityWindow(licence.validFrom, licence.expiresAt, new Date());

      const changed = await tx.licenceRecord.updateMany({
        where: { id: licenceId, rightsHolderId: userId, status: LicenceStatus.DRAFT },
        data: { status: LicenceStatus.PENDING, submittedAt: new Date() },
      });
      if (changed.count !== 1) throw new ConflictException('This licence application has already changed. Refresh and try again.');
      const publicationChanged = await tx.publication.updateMany({
        where: { id: licence.publicationId, creatorId: userId, status: { in: ['DRAFT', 'REJECTED'] } },
        data: { status: 'SUBMITTED' },
      });
      if (publicationChanged.count !== 1) throw new ConflictException('The publication changed before submission could finish.');
      await this.writeAudit(tx, userId, 'LICENCE_SUBMITTED', 'LicenceRecord', licenceId, { publicationId: licence.publicationId, publicationVersionId: licence.publicationVersionId });
      return { id: licenceId, status: LicenceStatus.PENDING, submittedAt: new Date().toISOString(), message: 'Your rights declaration and evidence have been submitted for human review.' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listMine(userId: string) {
    const records = await this.prisma.licenceRecord.findMany({
      where: { rightsHolderId: userId }, orderBy: [{ publicationId: 'asc' }, { versionNumber: 'desc' }], take: 100,
      select: {
        id: true, publicationId: true, versionNumber: true, status: true, licenceType: true, rightsHolderName: true,
        ownershipBasis: true, sourceReference: true, territoryMode: true, territories: true, validFrom: true, expiresAt: true,
        submittedAt: true, approvedAt: true, decisionReason: true, createdAt: true, updatedAt: true,
        publication: { select: { title: true, status: true } },
        rights: { select: { rightType: true, allowed: true, conditions: true } },
        documents: { select: { id: true, documentType: true, originalName: true, detectedMime: true, sizeBytes: true, checksumSha256: true, status: true, uploadedAt: true } },
        reviews: { orderBy: { createdAt: 'desc' }, select: { decision: true, publicReason: true, createdAt: true } },
      },
    });
    return records.map((record) => this.serialiseLicence(record));
  }

  async getMine(userId: string, licenceId: string) {
    const record = await this.prisma.licenceRecord.findFirst({
      where: { id: licenceId, rightsHolderId: userId },
      select: {
        id: true, publicationId: true, publicationVersionId: true, versionNumber: true, status: true,
        licenceType: true, rightsHolderName: true, ownershipBasis: true, sourceReference: true,
        territoryMode: true, territories: true, validFrom: true, expiresAt: true, submittedAt: true,
        approvedAt: true, decisionReason: true, createdAt: true, updatedAt: true,
        publication: { select: { title: true, status: true } },
        rights: { select: { rightType: true, allowed: true, conditions: true } },
        documents: { select: { id: true, documentType: true, originalName: true, detectedMime: true, sizeBytes: true, checksumSha256: true, status: true, uploadedAt: true } },
        reviews: { orderBy: { createdAt: 'desc' }, select: { decision: true, publicReason: true, createdAt: true } },
      },
    });
    if (!record) throw new NotFoundException('Licence application not found.');
    return this.serialiseLicence(record);
  }

  async reviewQueue(reviewerId: string) {
    const items = await this.prisma.licenceRecord.findMany({
      where: {
        OR: [
          { status: LicenceStatus.PENDING },
          { status: LicenceStatus.UNDER_REVIEW, reviewerId },
        ],
        NOT: { OR: [{ rightsHolderId: reviewerId }, { publication: { creatorId: reviewerId } }] },
      },
      orderBy: [{ submittedAt: 'asc' }, { createdAt: 'asc' }], take: 50,
      select: {
        id: true, status: true, versionNumber: true, licenceType: true, rightsHolderName: true,
        submittedAt: true, createdAt: true, reviewerId: true,
        publication: { select: { id: true, title: true, creator: { select: { email: true } } } },
        documents: { select: { id: true, documentType: true, originalName: true, detectedMime: true, sizeBytes: true, status: true, uploadedAt: true } },
      },
    });
    return items.map((item) => ({ ...item, documents: item.documents.map((doc) => ({ ...doc, sizeBytes: doc.sizeBytes.toString() })) }));
  }

  async getReviewDetail(reviewerId: string, licenceId: string) {
    const record = await this.prisma.licenceRecord.findUnique({
      where: { id: licenceId },
      include: {
        publication: { select: { id: true, title: true, description: true, priceMinor: true, currency: true, status: true, creatorId: true, creator: { select: { email: true, profile: { select: { displayName: true } } } } } },
        rightsHolder: { select: { id: true, email: true, profile: { select: { displayName: true } } } },
        rights: true,
        documents: { select: { id: true, documentType: true, originalName: true, detectedMime: true, sizeBytes: true, checksumSha256: true, status: true, uploadedAt: true } },
        reviews: { orderBy: { createdAt: 'desc' }, include: { reviewer: { select: { email: true, profile: { select: { displayName: true } } } } } },
      },
    });
    if (!record || (record.status !== LicenceStatus.PENDING && record.status !== LicenceStatus.UNDER_REVIEW)) throw new NotFoundException('Licence application not found.');
    this.assertNoReviewConflict(reviewerId, record.rightsHolderId, record.publication.creatorId);
    if (record.status === LicenceStatus.UNDER_REVIEW && record.reviewerId !== reviewerId) throw new NotFoundException('Licence application not found.');
    return {
      ...record,
      publication: { ...record.publication, priceMinor: record.publication.priceMinor?.toString() ?? null },
      documents: record.documents.map((doc) => ({ ...doc, sizeBytes: doc.sizeBytes.toString() })),
      reviews: record.reviews.map(({ internalNotes, ...review }) => ({ ...review, internalNotes })),
    };
  }

  async claimReview(reviewerId: string, licenceId: string) {
    const record = await this.prisma.licenceRecord.findUnique({ where: { id: licenceId }, select: { id: true, status: true, rightsHolderId: true, publication: { select: { creatorId: true } } } });
    if (!record) throw new NotFoundException('Licence application not found.');
    this.assertNoReviewConflict(reviewerId, record.rightsHolderId, record.publication.creatorId);
    if (record.status === LicenceStatus.UNDER_REVIEW) {
      const current = await this.prisma.licenceRecord.findUnique({ where: { id: licenceId }, select: { reviewerId: true } });
      if (current?.reviewerId === reviewerId) return { id: licenceId, status: LicenceStatus.UNDER_REVIEW, claimed: true };
      throw new ConflictException('This application is already assigned to another reviewer.');
    }
    const claimed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.licenceRecord.updateMany({ where: { id: licenceId, status: LicenceStatus.PENDING }, data: { status: LicenceStatus.UNDER_REVIEW, reviewerId } });
      if (result.count !== 1) throw new ConflictException('This application is no longer available to claim.');
      await this.writeAudit(tx, reviewerId, 'LICENCE_REVIEW_CLAIMED', 'LicenceRecord', licenceId, {});
      return { id: licenceId, status: LicenceStatus.UNDER_REVIEW, claimed: true };
    });
    return claimed;
  }

  async review(reviewerId: string, licenceId: string, dto: ReviewLicenceDto) {
    const reviewerDecisions: string[] = [LicenceReviewDecision.APPROVE, LicenceReviewDecision.REQUEST_CHANGES, LicenceReviewDecision.REJECT];
    if (!reviewerDecisions.includes(dto.decision)) throw new BadRequestException('This is not a valid reviewer decision.');

    return this.prisma.$transaction(async (tx) => {
      const record = await tx.licenceRecord.findUnique({
        where: { id: licenceId },
        include: {
          rights: true,
          documents: { select: { status: true } },
          publication: {
            select: {
              id: true, creatorId: true, priceMinor: true,
              versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { id: true, originalFile: { select: { status: true } } } },
            },
          },
        },
      });
      if (!record) throw new NotFoundException('Licence application not found.');
      this.assertNoReviewConflict(reviewerId, record.rightsHolderId, record.publication.creatorId);
      if (record.status !== LicenceStatus.UNDER_REVIEW || record.reviewerId !== reviewerId) throw new ConflictException('Claim this application before submitting a review decision.');

      if (dto.decision === LicenceReviewDecision.APPROVE) {
        const latestVersion = record.publication.versions[0];
        if (!latestVersion || latestVersion.id !== record.publicationVersionId || latestVersion.originalFile.status !== DocumentStatus.CLEAN) {
          throw new ConflictException('The reviewed manuscript version is no longer the current clean version. Approval is blocked.');
        }
        if (!record.documents.some((item) => item.status === DocumentStatus.CLEAN)) throw new ConflictException('Approval requires at least one clean evidence document.');
        this.validateStoredRights(record.rights, record.publication.priceMinor);
        this.validateValidityWindow(record.validFrom, record.expiresAt, new Date());
      }

      const targetStatus = dto.decision === LicenceReviewDecision.APPROVE
        ? LicenceStatus.APPROVED
        : dto.decision === LicenceReviewDecision.REQUEST_CHANGES ? LicenceStatus.NEEDS_CHANGES : LicenceStatus.REJECTED;
      const publicationStatus = dto.decision === LicenceReviewDecision.APPROVE
        ? 'APPROVED'
        : dto.decision === LicenceReviewDecision.REQUEST_CHANGES ? 'DRAFT' : 'REJECTED';

      const changed = await tx.licenceRecord.updateMany({
        where: { id: licenceId, status: LicenceStatus.UNDER_REVIEW, reviewerId },
        data: { status: targetStatus, approvedAt: targetStatus === LicenceStatus.APPROVED ? new Date() : null, decisionReason: dto.publicReason.trim(), reviewNotes: dto.internalNotes.trim() || null },
      });
      if (changed.count !== 1) throw new ConflictException('The application changed while the decision was being recorded.');
      await tx.licenceReview.create({ data: { licenceId, reviewerId, decision: dto.decision, publicReason: dto.publicReason.trim(), internalNotes: dto.internalNotes.trim() || null } });
      const publicationChanged = await tx.publication.updateMany({ where: { id: record.publication.id, status: 'SUBMITTED' }, data: { status: publicationStatus } });
      if (publicationChanged.count !== 1) throw new ConflictException('The publication state changed while the review was being recorded.');
      await this.writeAudit(tx, reviewerId, `LICENCE_${dto.decision}`, 'LicenceRecord', licenceId, { publicationId: record.publication.id, targetStatus });
      return { id: licenceId, status: targetStatus, publicationStatus, decision: dto.decision };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async revoke(actorId: string, roles: string[], licenceId: string, dto: RevokeLicenceDto) {
    if (!roles.some((role) => ADMIN_ROLES.includes(role))) throw new ForbiddenException('Administrative permission is required to revoke a licence.');
    const record = await this.prisma.licenceRecord.findUnique({ where: { id: licenceId }, select: { id: true, status: true, publicationId: true, rightsHolderId: true, publication: { select: { creatorId: true } } } });
    if (!record) throw new NotFoundException('Licence record not found.');
    this.assertNoReviewConflict(actorId, record.rightsHolderId, record.publication.creatorId);
    if (record.status !== LicenceStatus.APPROVED) throw new ConflictException('Only an approved licence can be revoked.');
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.licenceRecord.updateMany({ where: { id: licenceId, status: LicenceStatus.APPROVED }, data: { status: LicenceStatus.REVOKED, decisionReason: dto.reason.trim() } });
      if (changed.count !== 1) throw new ConflictException('The licence changed before revocation could finish.');
      await tx.publication.update({ where: { id: record.publicationId }, data: { status: 'SUSPENDED' } });
      await tx.licenceReview.create({ data: { licenceId, reviewerId: actorId, decision: LicenceReviewDecision.REVOKE, publicReason: dto.reason.trim(), internalNotes: null } });
      await this.writeAudit(tx, actorId, 'LICENCE_REVOKED', 'LicenceRecord', licenceId, { publicationId: record.publicationId });
      return { id: licenceId, status: LicenceStatus.REVOKED, publicationStatus: 'SUSPENDED' };
    });
  }

  async expireOverdue(actorId: string, roles: string[]) {
    if (!roles.some((role) => ADMIN_ROLES.includes(role))) throw new ForbiddenException('Administrative permission is required.');
    const now = new Date();
    const overdue = await this.prisma.licenceRecord.findMany({ where: { status: LicenceStatus.APPROVED, expiresAt: { lte: now } }, select: { id: true, publicationId: true } });
    let expired = 0;
    for (const item of overdue) {
      await this.prisma.$transaction(async (tx) => {
        const result = await tx.licenceRecord.updateMany({ where: { id: item.id, status: LicenceStatus.APPROVED, expiresAt: { lte: now } }, data: { status: LicenceStatus.EXPIRED, decisionReason: 'Licence validity period elapsed.' } });
        if (!result.count) return;
        await tx.publication.update({ where: { id: item.publicationId }, data: { status: 'SUSPENDED' } });
        await tx.licenceReview.create({ data: { licenceId: item.id, reviewerId: actorId, decision: LicenceReviewDecision.EXPIRE, publicReason: 'The declared licence validity period elapsed.', internalNotes: 'System expiry processing initiated by an administrator.' } });
        await this.writeAudit(tx, actorId, 'LICENCE_EXPIRED', 'LicenceRecord', item.id, { publicationId: item.publicationId });
        expired += 1;
      });
    }
    return { processed: overdue.length, expired };
  }

  async getEvidenceContent(actorId: string, roles: string[], licenceId: string, documentId: string) {
    const document = await this.prisma.licenceDocument.findFirst({
      where: { id: documentId, licenceId },
      select: { storageKey: true, originalName: true, detectedMime: true, status: true, licence: { select: { status: true, reviewerId: true, rightsHolderId: true, publication: { select: { creatorId: true } } } } },
    });
    if (!document) throw new NotFoundException('Evidence document not found.');
    const isOwner = document.licence.rightsHolderId === actorId || document.licence.publication.creatorId === actorId;
    const isReviewer = roles.some((role) => PRIVILEGED_REVIEW_ROLES.includes(role));
    if (!isOwner && !isReviewer) throw new NotFoundException('Evidence document not found.');
    if (isReviewer && (document.licence.rightsHolderId === actorId || document.licence.publication.creatorId === actorId)) {
      throw new ForbiddenException('A person connected to this publication cannot inspect it as a reviewer.');
    }
    if (isReviewer) {
      const isReviewable = document.licence.status === LicenceStatus.PENDING || document.licence.status === LicenceStatus.UNDER_REVIEW;
      const isAdmin = roles.some((role) => ADMIN_ROLES.includes(role));
      if (!isReviewable || (!isAdmin && document.licence.status === LicenceStatus.UNDER_REVIEW && document.licence.reviewerId !== actorId)) {
        throw new NotFoundException('Evidence document not found.');
      }
    }
    if (document.status !== DocumentStatus.CLEAN) throw new ConflictException('Only malware-scanned evidence can be inspected.');
    const body = await this.storage.getProtectedObject(document.storageKey);
    return { body, contentType: document.detectedMime, filename: document.originalName };
  }

  async getReviewManuscript(reviewerId: string, licenceId: string) {
    const record = await this.prisma.licenceRecord.findUnique({
      where: { id: licenceId },
      select: {
        status: true, reviewerId: true, rightsHolderId: true, publicationVersionId: true,
        publication: { select: { creatorId: true } },
      },
    });
    if (!record || record.status !== LicenceStatus.UNDER_REVIEW || record.reviewerId !== reviewerId || !record.publicationVersionId) {
      throw new NotFoundException('Claim this application before opening its manuscript.');
    }
    this.assertNoReviewConflict(reviewerId, record.rightsHolderId, record.publication.creatorId);
    const version = await this.prisma.publicationVersion.findUnique({
      where: { id: record.publicationVersionId },
      select: { originalFile: { select: { storageKey: true, detectedMime: true, status: true } } },
    });
    if (!version || version.originalFile.status !== DocumentStatus.CLEAN) throw new ConflictException('Only a malware-scanned manuscript can be opened.');
    const body = await this.storage.getProtectedObject(version.originalFile.storageKey);
    await this.prisma.$transaction((tx) => this.writeAudit(tx, reviewerId, 'MANUSCRIPT_REVIEW_DOWNLOADED', 'LicenceRecord', licenceId, {}));
    return { body, contentType: version.originalFile.detectedMime };
  }

  private validateDeclaration(dto: {
    territoryMode: TerritoryMode;
    territories: string[];
    validFrom?: string;
    expiresAt?: string;
    rights: Array<{ rightType: LicenceRightType; allowed: boolean }>;
  }): void {
    if (dto.territoryMode === TerritoryMode.SPECIFIC_COUNTRIES && dto.territories.length === 0) throw new BadRequestException('Choose at least one ISO country code for restricted territories.');
    if (dto.territoryMode === TerritoryMode.WORLDWIDE && dto.territories.length > 0) throw new BadRequestException('Territories must be empty when worldwide rights are declared.');
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : new Date();
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && expiresAt <= validFrom) throw new BadRequestException('The expiry date must be later than the licence start date.');
    const supplied = dto.rights.map((right) => right.rightType);
    if (new Set(supplied).size !== supplied.length) throw new BadRequestException('Each licence right must be declared exactly once.');
    const missing = REQUIRED_RIGHTS.filter((right) => !supplied.includes(right));
    if (missing.length) throw new BadRequestException(`Explicitly declare every licence right. Missing: ${missing.join(', ')}.`);
    if (!dto.rights.find((right) => right.rightType === LicenceRightType.ONLINE_READING)?.allowed) throw new BadRequestException('ONLINE_READING permission is required for FOLIO publication.');
  }

  private validateStoredRights(rights: Array<{ rightType: LicenceRightType; allowed: boolean }>, priceMinor: bigint | null): void {
    const byType = new Map(rights.map((right) => [right.rightType, right.allowed]));
    const missing = REQUIRED_RIGHTS.filter((right) => !byType.has(right));
    if (missing.length) throw new BadRequestException(`Licence record is incomplete. Missing rights: ${missing.join(', ')}.`);
    if (byType.get(LicenceRightType.ONLINE_READING) !== true) throw new BadRequestException('Online reading must be expressly permitted.');
    if (priceMinor !== null && priceMinor > BigInt(0) && byType.get(LicenceRightType.COMMERCIAL_DISTRIBUTION) !== true) {
      throw new BadRequestException('Commercial distribution must be expressly permitted for a paid publication.');
    }
  }

  private validateValidityWindow(validFrom: Date | null, expiresAt: Date | null, now: Date): void {
    if (validFrom && validFrom > now) throw new ConflictException('This licence is not effective yet.');
    if (expiresAt && expiresAt <= now) throw new ConflictException('This licence has expired.');
  }

  private rightRows(rights: CreateLicenceApplicationDto['rights']) {
    return rights.map((right) => ({
      rightType: right.rightType,
      allowed: right.allowed,
      ...(right.conditions ? { conditions: right.conditions as Prisma.InputJsonValue } : {}),
    }));
  }

  private detectEvidenceMime(buffer: Buffer, filename: string): EvidenceMime {
    const extension = extname(filename).toLowerCase();
    const isPdf = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (isPdf && extension === '.pdf') return 'application/pdf';
    if (isPng && extension === '.png') return 'image/png';
    if (isJpeg && ['.jpg', '.jpeg'].includes(extension)) return 'image/jpeg';
    throw new BadRequestException('Evidence must be a valid PDF, PNG or JPEG whose filename extension matches its content.');
  }

  private safeFilename(filename: string): string {
    const safe = win32.basename(basename(filename || 'evidence'))
      .replace(/[\u0000-\u001f\u007f]/g, '_').replace(/[\\/]/g, '_').trim().slice(0, 200);
    if (!safe) throw new BadRequestException('Evidence filename is invalid.');
    return safe;
  }

  private assertNoReviewConflict(reviewerId: string, rightsHolderId: string, creatorId: string): void {
    if (reviewerId === rightsHolderId || reviewerId === creatorId) throw new ForbiddenException('Conflict of interest: authors and rights-holders cannot review their own publication.');
  }

  private serialiseLicence<T extends { documents: Array<{ sizeBytes: bigint }> }>(record: T) {
    return { ...record, documents: record.documents.map((doc) => ({ ...doc, sizeBytes: doc.sizeBytes.toString() })) };
  }

  private async writeAudit(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata: Prisma.InputJsonValue,
  ): Promise<void> {
    // Serialize global audit-chain appends across concurrent transactions.
    await tx.$queryRaw`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(905032851)
  )
  SELECT 1::int AS locked FROM lock_result
`;
    const previous = await tx.auditLog.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { entryHash: true } });
    const event = { actorUserId, action, resourceType, resourceId, metadata, at: new Date().toISOString() };
    const entryHash = createHash('sha256').update(`${previous?.entryHash ?? ''}\n${JSON.stringify(event)}`).digest('hex');
    await tx.auditLog.create({
      data: { actorUserId, action, resourceType, resourceId, metadata, previousHash: previous?.entryHash ?? null, entryHash },
    });
  }
}
