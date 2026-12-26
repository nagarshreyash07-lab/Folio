import { Body, Controller, Get, Param, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateManuscriptDto } from './dto/create-manuscript.dto';
import { ManuscriptService } from './manuscript.service';
import { UploadRateLimitGuard } from './upload-rate-limit.guard';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

@Controller('manuscripts')
@UseGuards(SessionGuard, RolesGuard)
@Roles('AUTHOR')
export class ManuscriptController {
  constructor(private readonly manuscripts: ManuscriptService) {}

  @Post()
  @UseGuards(UploadRateLimitGuard)
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 4, parts: 5, fieldNameSize: 100, fieldSize: 10_000 },
  }))
  upload(@Req() request: Request, @Body() dto: CreateManuscriptDto, @UploadedFile() file?: Express.Multer.File) {
    return this.manuscripts.upload(request.user!.id, dto, file);
  }

  @Post(':publicationId/rescan')
  @UseGuards(UploadRateLimitGuard)
  rescan(@Req() request: Request, @Param('publicationId') publicationId: string) {
    return this.manuscripts.rescan(request.user!.id, publicationId);
  }

  @Get('me')
  listMine(@Req() request: Request) {
    return this.manuscripts.listMine(request.user!.id);
  }

  @Get('me/:publicationId')
  getMine(@Req() request: Request, @Param('publicationId') publicationId: string) {
    return this.manuscripts.getMine(request.user!.id, publicationId);
  }
}
