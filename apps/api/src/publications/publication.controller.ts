import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req, Res,
  UploadedFile, UseGuards, UseInterceptors, ParseUUIDPipe } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { UploadRateLimitGuard } from '../manuscripts/upload-rate-limit.guard';
import type { Request, Response } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PublicationService } from './publication.service';
import { UpdatePublicationDto } from './dto/update-publication.dto';
import { CatalogueQueryDto } from './dto/catalogue-query.dto';
import { PublisherProfileDto } from './dto/publisher-profile.dto';
import { FeaturePublicationDto } from './dto/feature-publication.dto';

@Controller('publications')
@UseGuards(SessionGuard, RolesGuard)
@Roles('AUTHOR')
export class PublicationController {
  constructor(private readonly publications: PublicationService) {}

  @Get('me') listMine(@Req() request: Request) {
    return this.publications.listMine(request.user!.id);
  }

  @Patch(':publicationId') updateMine(@Req() request: Request, @Param('publicationId') id: string, @Body() dto: UpdatePublicationDto) {
    return this.publications.updateMine(request.user!.id, id, dto);
  }

  @Post(':publicationId/cover')
  @UseGuards(UploadRateLimitGuard)
  @UseInterceptors(FileInterceptor('cover', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 1 } }))
  uploadCover(@Req() request: Request, @Param('publicationId') id: string, @UploadedFile() file?: Express.Multer.File) {
    return this.publications.uploadCover(request.user!.id, id, file);
  }

  @Get(':publicationId/cover')
  async getMyCover(@Req() request: Request, @Param('publicationId') id: string, @Res() response: Response) {
    const cover = await this.publications.getMyCover(request.user!.id, id);
    response.setHeader('Content-Type', cover.mime);
    response.setHeader('Content-Length', cover.buffer.byteLength);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    response.setHeader('ETag', `"${cover.checksum}"`);
    response.send(cover.buffer);
  }
}

@Controller('catalogue')
export class CatalogueController {
  constructor(private readonly publications: PublicationService) {}

  @Get() list(@Query() query: CatalogueQueryDto) {
    return this.publications.listPublic(query);
  }

  @Get('categories') categories() {
    return this.publications.listCategories();
  }

  @Get(':slug/cover')
  async cover(@Param('slug') slug: string, @Res() response: Response) {
    const cover = await this.publications.getPublicCover(slug);
    const etag = `"${cover.checksum}"`;
    if (response.req.headers['if-none-match'] === etag) { response.status(304).end(); return; }
    response.setHeader('Content-Type', cover.mime);
    response.setHeader('Content-Length', cover.buffer.byteLength);
    response.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    response.setHeader('ETag', etag);
    response.setHeader('Last-Modified', cover.updatedAt.toUTCString());
    response.send(cover.buffer);
  }

  @Get(':slug') detail(@Param('slug') slug: string) {
    return this.publications.getPublicPublication(slug);
  }
}

@Controller('authors')
export class AuthorPublicController {
  constructor(private readonly publications: PublicationService) {}
  @Get(':authorId') profile(@Param('authorId', ParseUUIDPipe) authorId: string) {
    return this.publications.getAuthorPage(authorId);
  }
}

@Controller('publishers')
export class PublisherPublicController {
  constructor(private readonly publications: PublicationService) {}
  @Get(':slug') profile(@Param('slug') slug: string) {
    return this.publications.getPublisherPage(slug);
  }
}

@Controller('publisher')
@UseGuards(SessionGuard, RolesGuard)
@Roles('PUBLISHER')
export class PublisherProfileController {
  constructor(private readonly publications: PublicationService) {}
  @Get('profile/me') getMine(@Req() request: Request) {
    return this.publications.getMyPublisherProfile(request.user!.id);
  }
  @Put('profile/me') save(@Req() request: Request, @Body() dto: PublisherProfileDto) {
    return this.publications.upsertPublisherProfile(request.user!.id, dto);
  }
}

@Controller('admin/publications')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class PublicationAdminController {
  constructor(private readonly publications: PublicationService) {}
  @Get('ready') ready() { return this.publications.listReadyToPublish(); }
  @Post(':publicationId/publish') publish(@Req() request: Request, @Param('publicationId') id: string) {
    return this.publications.publish(request.user!.id, id);
  }
  @Post(':publicationId/feature') feature(@Req() request: Request, @Param('publicationId') id: string, @Body() dto: FeaturePublicationDto) {
    return this.publications.setFeatured(request.user!.id, id, dto.featured);
  }
}

@Controller('admin/publishers')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class PublisherAdminController {
  constructor(private readonly publications: PublicationService) {}
  @Post(':profileId/verify') verify(@Req() request: Request, @Param('profileId') id: string) {
    return this.publications.verifyPublisherProfile(request.user!.id, id, true);
  }
  @Post(':profileId/unverify') unverify(@Req() request: Request, @Param('profileId') id: string) {
    return this.publications.verifyPublisherProfile(request.user!.id, id, false);
  }
}
