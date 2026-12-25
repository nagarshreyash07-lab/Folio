import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { NotificationsService } from './notifications.service';
class PreferenceDto { @IsBoolean() emailEnabled!: boolean; }
@Controller('me/notifications')
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}
  @Get() inbox(@Req() req: Request, @Query('page', new ParseIntPipe({ optional: true })) page = 1) { return this.notifications.inbox(req.user!.id, page); }
  @Patch(':id/read') read(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) { return this.notifications.markRead(req.user!.id, id); }
  @Post('read-all') readAll(@Req() req: Request) { return this.notifications.markAllRead(req.user!.id); }
  @Get('preferences') preferences(@Req() req: Request) { return this.notifications.preferences(req.user!.id); }
  @Patch('preferences') updatePreferences(@Req() req: Request, @Body() dto: PreferenceDto) { return this.notifications.updatePreferences(req.user!.id, dto.emailEnabled); }
}
