import { BadRequestException, Injectable, InternalServerErrorException, Logger, NotFoundException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { basename, extname, win32 } from 'node:path';
import { PrismaService } from '../database/prisma.service';
import { ClamAvScannerService } from './clamav-scanner.service';
import { CreateManuscriptDto } from './dto/create-manuscript.dto';
import { DocumentValidationService } from './document-validation.service';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

@Injectable()
export class ManuscriptService {
  private readonly logger = new Logger(ManuscriptService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: PrivateObjectStorageService,
    private readonly validator: DocumentValidationService,
    private readonly scanner: ClamAvScannerService,
  ) {
    if (process.env.NODE_ENV === 'production' && !process.env.CLAMAV_HOST) {
      throw new Error('CLAMAV_HOST is required in production; manuscript ingestion must not bypass malware scanning.');
    }
  }

  async upload(userId: string, dto: CreateManuscriptDto, file?: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('A PDF or EPUB manuscript is required.');
    if (file.size > MAX_FILE_BYTES || file.buffer.byteLength > MAX_FILE_BYTES) {
      throw new BadRequestException('Manuscripts must be 50 MB or smaller.');
    }

    const originalName = this.sanitiseFilename(file.originalname);
    const format = await this.validator.detectAndValidate(file.buffer, originalName);
    const checksumSha256 = createHash('sha256').update(file.buffer).digest('hex');
    const extension = format.toLowerCase();
    const quarantineKey = `quarantine/${randomUUID()}.${extension}`;
    const cleanKey = `originals/${randomUUID()}.${extension}`;
    let storageKey = quarantineKey;
    const storedKeys = [quarantineKey, cleanKey];

    await this.storage.putQuarantinedObject(quarantineKey, file.buffer, checksumSha256);

    let documentStatus: 'UPLOADED' | 'CLEAN' | 'INFECTED' | 'FAILED' = 'UPLOADED';
    let scanMessage: string | null = 'Malware scanner is not configured; the manuscript remains quarantined.';
    try {
      const scan = await this.scanner.scan(file.buffer);
      if (scan === 'CLEAN') {
        await this.storage.promoteQuarantinedObject(quarantineKey, cleanKey, checksumSha256);
        storageKey = cleanKey;
        documentStatus = 'CLEAN';
        scanMessage = null;
      } else if (scan === 'INFECTED') {
        documentStatus = 'INFECTED';
        scanMessage = 'Malware was detected. The manuscript remains quarantined and cannot be submitted.';
      }
    } catch (error) {
      documentStatus = 'FAILED';
      scanMessage = 'Malware scanning failed. The manuscript remains quarantined.';
      try { await this.storage.deleteObject(cleanKey); }
      catch (cleanupError) { this.logger.error(`Failed to remove partially promoted object ${cleanKey}: ${(cleanupError as Error).message}`); }
      this.logger.error(`Malware scan failed for quarantined object ${storageKey}: ${(error as Error).message}`);
    }

    try {
      const publication = await this.prisma.$transaction(async (tx) => {
        const createdPublication = await tx.publication.create({
          data: {
            creatorId: userId,
            title: dto.title.trim(),
            subtitle: dto.subtitle?.trim() || null,
            description: dto.description?.trim() || null,
            language: dto.language ?? 'en',
            status: 'DRAFT',
          },
          select: { id: true, title: true, status: true, createdAt: true },
        });
        const publicationFile = await tx.publicationFile.create({
          data: {
            storageKey,
            bucketName: this.storage.bucketName,
            originalName,
            detectedMime: format === 'PDF' ? 'application/pdf' : 'application/epub+zip',
            uploadedById: userId,
            sizeBytes: BigInt(file.buffer.byteLength),
            checksumSha256,
            status: documentStatus,
          },
          select: { id: true, originalName: true, detectedMime: true, sizeBytes: true, checksumSha256: true, status: true, createdAt: true },
        });
        await tx.publicationVersion.create({
          data: {
            publicationId: createdPublication.id,
            versionNumber: 1,
            originalFileId: publicationFile.id,
            checksumSha256,
          },
        });
        return { ...createdPublication, file: publicationFile };
      });

      return {
        publication: {
          ...publication,
          file: { ...publication.file, sizeBytes: publication.file.sizeBytes.toString() },
        },
        scanMessage,
        nextStep: documentStatus === 'CLEAN'
          ? 'Complete the publication details and submit the required rights and licence evidence for human review.'
          : 'The manuscript is quarantined. It cannot be submitted for review or made publicly available until scanning succeeds.',
      };
    } catch (error) {
      for (const key of storedKeys) {
        try { await this.storage.deleteObject(key); }
        catch (cleanupError) { this.logger.error(`Failed to clean up orphaned object ${key}: ${(cleanupError as Error).message}`); }
      }
      throw error instanceof BadRequestException ? error : new InternalServerErrorException('The manuscript could not be registered. Please retry.');
    }
  }

  async listMine(userId: string) {
    const publications = await this.prisma.publication.findMany({
      where: { creatorId: userId, versions: { some: { originalFile: { uploadedById: userId } } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        title: true,
        subtitle: true,
        description: true,
        language: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          select: {
            versionNumber: true,
            originalFile: {
              select: {
                id: true,
                originalName: true,
                detectedMime: true,
                sizeBytes: true,
                checksumSha256: true,
                status: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    return publications.map((publication) => ({
      ...publication,
      versions: publication.versions.map((version) => ({
        ...version,
        originalFile: { ...version.originalFile, sizeBytes: version.originalFile.sizeBytes.toString() },
      })),
    }));
  }

  async getMine(userId: string, publicationId: string) {
    const publication = await this.prisma.publication.findFirst({
      where: { id: publicationId, creatorId: userId, versions: { some: { originalFile: { uploadedById: userId } } } },
      select: { id: true, title: true, status: true },
    });
    if (!publication) throw new NotFoundException('Manuscript not found.');
    return publication;
  }

  /** Re-runs the scanner on a quarantined file, e.g. one uploaded while ClamAV was not running. */
  async rescan(userId: string, publicationId: string) {
    const version = await this.prisma.publicationVersion.findFirst({
      where: { publicationId, publication: { creatorId: userId } },
      orderBy: { versionNumber: 'desc' },
      select: { originalFile: { select: { id: true, status: true, storageKey: true, checksumSha256: true } } },
    });
    if (!version) throw new NotFoundException('Manuscript not found.');
    const file = version.originalFile;
    if (file.status !== 'UPLOADED' && file.status !== 'FAILED') throw new ConflictException('This file does not need another scan.');

    const buffer = await this.storage.getProtectedObject(file.storageKey);
    let scan: 'CLEAN' | 'INFECTED' | 'UNAVAILABLE';
    try { scan = await this.scanner.scan(buffer); }
    catch (error) {
      this.logger.error(`Rescan failed for file ${file.id}: ${(error as Error).message}`);
      throw new ServiceUnavailableException('The virus scanner did not respond. It may still be starting; try again in a few minutes.');
    }
    if (scan === 'UNAVAILABLE') throw new ServiceUnavailableException('No virus scanner is configured. Set CLAMAV_HOST and start ClamAV.');
    if (scan === 'INFECTED') {
      await this.prisma.publicationFile.update({ where: { id: file.id }, data: { status: 'INFECTED' } });
      return { status: 'INFECTED', message: 'Malware was detected. This file cannot be submitted.' };
    }
    const cleanKey = `originals/${randomUUID()}${extname(file.storageKey)}`;
    await this.storage.promoteQuarantinedObject(file.storageKey, cleanKey, file.checksumSha256, false);
    await this.prisma.publicationFile.update({ where: { id: file.id }, data: { status: 'CLEAN', storageKey: cleanKey } });
    await this.storage.deleteObject(file.storageKey).catch((error: Error) => this.logger.error(`Quarantine cleanup failed: ${error.message}`));
    return { status: 'CLEAN', message: 'Scan passed. You can now apply for rights.' };
  }

  private sanitiseFilename(value: string): string {
    const name = win32.basename(basename(value || 'manuscript'))
      .replace(/[\u0000-\u001f\u007f]/g, '_')
      .replace(/[\\/]/g, '_')
      .trim()
      .slice(0, 255);
    if (!name || !['.pdf', '.epub'].includes(extname(name).toLowerCase())) {
      throw new BadRequestException('Only PDF and EPUB files are supported.');
    }
    return name;
  }
}
