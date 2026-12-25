import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AdminGrantEntitlementDto } from './dto/admin-grant-entitlement.dto';
import { EntitlementReasonDto } from './dto/entitlement-reason.dto';
import { EntitlementService } from './entitlement.service';

@Controller('library')
@UseGuards(SessionGuard)
export class LibraryController {
  constructor(private readonly entitlements: EntitlementService) {}

  @Get()
  getMine(@Req() request: Request) {
    return this.entitlements.getMyLibrary(request.user!.id);
  }

  @Get(':entitlementId/history')
  history(@Req() request: Request, @Param('entitlementId', new ParseUUIDPipe()) entitlementId: string) {
    return this.entitlements.getHistory(request.user!.id, entitlementId);
  }

  @Post('free/:publicationId/claim')
  claimFree(@Req() request: Request, @Param('publicationId', new ParseUUIDPipe()) publicationId: string) {
    return this.entitlements.claimFreePublication(request.user!.id, publicationId);
  }
}

@Controller('admin/entitlements')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class EntitlementAdminController {
  constructor(private readonly entitlements: EntitlementService) {}

  @Post('grant')
  grant(@Req() request: Request, @Body() dto: AdminGrantEntitlementDto) {
    return this.entitlements.adminGrant(request.user!.id, dto);
  }

  @Post(':entitlementId/suspend')
  suspend(@Req() request: Request, @Param('entitlementId', new ParseUUIDPipe()) id: string, @Body() dto: EntitlementReasonDto) {
    return this.entitlements.adminSuspend(request.user!.id, id, dto.reason);
  }

  @Post(':entitlementId/resume')
  resume(@Req() request: Request, @Param('entitlementId', new ParseUUIDPipe()) id: string, @Body() dto: EntitlementReasonDto) {
    return this.entitlements.adminResume(request.user!.id, id, dto.reason);
  }

  @Post(':entitlementId/revoke')
  revoke(@Req() request: Request, @Param('entitlementId', new ParseUUIDPipe()) id: string, @Body() dto: EntitlementReasonDto) {
    return this.entitlements.adminRevoke(request.user!.id, id, dto.reason);
  }
}
