import {
  Body, Controller, Delete, Get, Headers, Param, ParseIntPipe, Post, Req, Res, UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { ReaderService } from './reader.service';
import { StartReadingSessionDto } from './dto/start-reading-session.dto';
import { UpdateReadingProgressDto } from './dto/update-reading-progress.dto';
import { CreateBookmarkDto } from './dto/create-bookmark.dto';
import { CreateHighlightDto } from './dto/create-highlight.dto';
import { CreateReadingNoteDto } from './dto/create-reading-note.dto';
import { ReaderRateLimitGuard } from './reader-rate-limit.guard';

@Controller('reader')
@UseGuards(SessionGuard)
export class ReaderController {
  constructor(private readonly reader: ReaderService) {}

  @Post('sessions')
  start(@Req() request: Request, @Body() dto: StartReadingSessionDto) {
    return this.reader.startSession(request.user!.id, this.context(request), dto);
  }

  @Delete('sessions/:sessionId')
  revoke(@Req() request: Request, @Param('sessionId') sessionId: string) {
    return this.reader.revokeSession(request.user!.id, request.sessionId!, sessionId);
  }

  @Get('sessions/:sessionId/assets/:sequence')
  @UseGuards(ReaderRateLimitGuard)
  async asset(
    @Req() request: Request,
    @Param('sessionId') sessionId: string,
    @Param('sequence', ParseIntPipe) sequence: number,
    @Headers('x-folio-reader-token') token: string | undefined,
    @Res() response: Response,
  ) {
    const asset = await this.reader.getAsset(request.user!.id, request.sessionId!, sessionId, token, sequence);
    response.setHeader('Content-Type', asset.mimeType === 'text/plain' ? 'text/plain; charset=utf-8' : asset.mimeType);
    response.setHeader('Content-Length', asset.body.byteLength);
    response.setHeader('Cache-Control', 'private, no-store, max-age=0');
    response.setHeader('Pragma', 'no-cache');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    response.setHeader('ETag', `"${asset.checksum}"`);
    if (asset.title) response.setHeader('X-Folio-Asset-Title', encodeURIComponent(Array.from(asset.title).slice(0, 120).join('')));
    response.setHeader('Content-Disposition', 'inline');
    response.send(asset.body);
  }

  @Post('sessions/:sessionId/progress')
  @UseGuards(ReaderRateLimitGuard)
  progress(@Req() request: Request, @Param('sessionId') sessionId: string, @Headers('x-folio-reader-token') token: string | undefined, @Body() dto: UpdateReadingProgressDto) {
    return this.reader.updateProgress(request.user!.id, request.sessionId!, sessionId, token, dto);
  }

  @Get('sessions/:sessionId/annotations')
  @UseGuards(ReaderRateLimitGuard)
  annotations(@Req() request: Request, @Param('sessionId') sessionId: string, @Headers('x-folio-reader-token') token: string | undefined) {
    return this.reader.getAnnotations(request.user!.id, request.sessionId!, sessionId, token);
  }

  @Post('sessions/:sessionId/bookmarks')
  @UseGuards(ReaderRateLimitGuard)
  bookmark(@Req() request: Request, @Param('sessionId') sessionId: string, @Headers('x-folio-reader-token') token: string | undefined, @Body() dto: CreateBookmarkDto) {
    return this.reader.createBookmark(request.user!.id, request.sessionId!, sessionId, token, dto);
  }

  @Post('sessions/:sessionId/highlights')
  @UseGuards(ReaderRateLimitGuard)
  highlight(@Req() request: Request, @Param('sessionId') sessionId: string, @Headers('x-folio-reader-token') token: string | undefined, @Body() dto: CreateHighlightDto) {
    return this.reader.createHighlight(request.user!.id, request.sessionId!, sessionId, token, dto);
  }

  @Post('sessions/:sessionId/notes')
  @UseGuards(ReaderRateLimitGuard)
  note(@Req() request: Request, @Param('sessionId') sessionId: string, @Headers('x-folio-reader-token') token: string | undefined, @Body() dto: CreateReadingNoteDto) {
    return this.reader.createNote(request.user!.id, request.sessionId!, sessionId, token, dto);
  }

  private context(request: Request) {
    return {
      authSessionId: request.sessionId!,
      userAgent: Array.isArray(request.headers['user-agent']) ? request.headers['user-agent'].join(' ').slice(0, 512) : request.headers['user-agent'],
      ipAddress: request.ip || request.socket.remoteAddress,
    };
  }
}
