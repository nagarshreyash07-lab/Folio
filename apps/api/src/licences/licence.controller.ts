import {
  Body, Controller, Get, Header, Param, Patch, Post, Req, StreamableFile,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UploadRateLimitGuard } from '../manuscripts/upload-rate-limit.guard';
import { CreateLicenceApplicationDto } from './dto/create-licence-application.dto';
import { UploadLicenceEvidenceDto } from './dto/upload-licence-evidence.dto';
import { ReviewLicenceDto } from './dto/review-licence.dto';
import { RevokeLicenceDto } from './dto/revoke-licence.dto';
import { LicenceService } from './licence.service';

const MAX_EVIDENCE_BYTES = 20 * 1024 * 1024;

@Controller('licences')
@UseGuards(SessionGuard, RolesGuard)
@Roles('AUTHOR')
export class AuthorLicenceController {
  constructor(private readonly licences: LicenceService) {}

  @Post('publications/:publicationId/applications')
  createDraft(@Req() request: Request, @Param('publicationId') publicationId: string, @Body() dto: CreateLicenceApplicationDto) {
    return this.licences.createDraft(request.user!.id, publicationId, dto);
  }

  @Patch(':licenceId/draft')
  updateDraft(@Req() request: Request, @Param('licenceId') licenceId: string, @Body() dto: CreateLicenceApplicationDto) {
    return this.licences.updateDraft(request.user!.id, licenceId, dto);
  }

  @Post(':licenceId/evidence')
  @UseGuards(UploadRateLimitGuard)
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: MAX_EVIDENCE_BYTES, files: 1, fields: 2, parts: 3, fieldNameSize: 100, fieldSize: 1000 },
  }))
  uploadEvidence(
    @Req() request: Request,
    @Param('licenceId') licenceId: string,
    @Body() dto: UploadLicenceEvidenceDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.licences.uploadEvidence(request.user!.id, licenceId, dto.documentType, file);
  }

  @Post(':licenceId/discard')
  discard(@Req() request: Request, @Param('licenceId') licenceId: string) {
    return this.licences.discardDraft(request.user!.id, licenceId);
  }

  @Post(':licenceId/submit')
  submit(@Req() request: Request, @Param('licenceId') licenceId: string) {
    return this.licences.submit(request.user!.id, licenceId);
  }

  @Get('me')
  listMine(@Req() request: Request) { return this.licences.listMine(request.user!.id); }

  @Get('me/:licenceId')
  getMine(@Req() request: Request, @Param('licenceId') licenceId: string) { return this.licences.getMine(request.user!.id, licenceId); }
}

@Controller('licences/review')
@UseGuards(SessionGuard, RolesGuard)
@Roles('REVIEWER', 'ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class LicenceReviewController {
  constructor(private readonly licences: LicenceService) {}

  @Get('queue')
  queue(@Req() request: Request) { return this.licences.reviewQueue(request.user!.id); }

  @Get(':licenceId')
  detail(@Req() request: Request, @Param('licenceId') licenceId: string) { return this.licences.getReviewDetail(request.user!.id, licenceId); }

  @Get(':licenceId/manuscript')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async manuscript(@Req() request: Request, @Param('licenceId') licenceId: string) {
    const file = await this.licences.getReviewManuscript(request.user!.id, licenceId);
    return new StreamableFile(file.body, { type: file.contentType, disposition: 'attachment' });
  }

  @Post(':licenceId/claim')
  claim(@Req() request: Request, @Param('licenceId') licenceId: string) { return this.licences.claimReview(request.user!.id, licenceId); }

  @Post(':licenceId/decision')
  decide(@Req() request: Request, @Param('licenceId') licenceId: string, @Body() dto: ReviewLicenceDto) {
    return this.licences.review(request.user!.id, licenceId, dto);
  }
}

@Controller('licences/admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class LicenceAdminController {
  constructor(private readonly licences: LicenceService) {}

  @Post(':licenceId/revoke')
  revoke(@Req() request: Request, @Param('licenceId') licenceId: string, @Body() dto: RevokeLicenceDto) {
    return this.licences.revoke(request.user!.id, request.user!.roles, licenceId, dto);
  }

  @Post('expire-overdue')
  expireOverdue(@Req() request: Request) { return this.licences.expireOverdue(request.user!.id, request.user!.roles); }
}

@Controller('licences')
@UseGuards(SessionGuard)
export class LicenceEvidenceController {
  constructor(private readonly licences: LicenceService) {}

  @Get(':licenceId/evidence/:documentId/content')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async content(@Req() request: Request, @Param('licenceId') licenceId: string, @Param('documentId') documentId: string) {
    const evidence = await this.licences.getEvidenceContent(request.user!.id, request.user!.roles, licenceId, documentId);
    const safeName = evidence.filename.replace(/["\\\r\n]/g, '_');
    return new StreamableFile(evidence.body, {
      type: evidence.contentType,
      disposition: `attachment; filename="${safeName}"`,
    });
  }
}
