import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { AdminService } from './admin.service';
import { SetAdminDto } from './dto/set-admin.dto';
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class AdminController {
  constructor(private readonly admin: AdminService) {}
  @Get('overview') overview() { return this.admin.overview(); }
  @Get('users') users(@Query('page', new ParseIntPipe({ optional: true })) page = 1, @Query('search') search = '') { return this.admin.listUsers(page, search); }
  @Patch('users/:id/status') updateStatus(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateUserStatusDto) { return this.admin.updateUserStatus(req.user!.id, id, dto.status, dto.reason); }
  @Patch('users/:id/admin') @Roles('SUPER_ADMINISTRATOR') setAdmin(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: SetAdminDto) { return this.admin.setAdministrator(req.user!.id, id, dto.admin); }
  @Get('audit') audit(@Query('page', new ParseIntPipe({ optional: true })) page = 1) { return this.admin.audit(page); }
}
