import { Body, Controller, Delete, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import type { Request, Response } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { UserRateLimit } from '../security/user-rate-limit.guard';
import { OfflineService } from './offline.service';

class IssueDto {
  @IsUUID() publicationId!: string;
  @IsUUID() deviceId!: string;
  @IsString() @Length(1, 80) deviceName!: string;
  @IsOptional() @IsString() @MaxLength(1200) publicKey?: string;
}
class RenewDto {
  @IsUUID() deviceId!: string;
  @IsOptional() @IsString() @MaxLength(1200) publicKey?: string;
}
const uuid = new ParseUUIDPipe();

@Controller('reader/offline/licences')
@UseGuards(SessionGuard)
export class OfflineController {
  constructor(private readonly offline: OfflineService) {}

  /** The app signs in with a bearer token and no cookie; anything else is treated as a browser. */
  private platform(req: Request): 'web' | 'android' {
    return req.headers['x-folio-client'] === 'android' && !req.headers.cookie && !req.headers.origin ? 'android' : 'web';
  }

  @Post() @UseGuards(UserRateLimit('offline-licence', 300, 3600))
  issue(@Req() req: Request, @Body() dto: IssueDto) { return this.offline.issue(req.user!.id, dto, this.platform(req)); }

  @Post(':id/renew') @UseGuards(UserRateLimit('offline-licence', 300, 3600))
  renew(@Req() req: Request, @Param('id', uuid) id: string, @Body() dto: RenewDto) { return this.offline.renew(req.user!.id, id, dto.deviceId, dto.publicKey); }

  @Get(':id/assets/:sequence') @UseGuards(UserRateLimit('offline-asset', 3000, 3600))
  async asset(@Req() req: Request, @Param('id', uuid) id: string, @Param('sequence', ParseIntPipe) sequence: number, @Res() res: Response) {
    const body = await this.offline.asset(req.user!.id, id, sequence);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(body);
  }

  @Delete(':id') remove(@Req() req: Request, @Param('id', uuid) id: string) { return this.offline.remove(req.user!.id, id); }
}
