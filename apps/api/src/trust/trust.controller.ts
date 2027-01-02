import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsString, IsUUID, Length } from 'class-validator';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRateLimit } from '../security/user-rate-limit.guard';
import { TrustService } from './trust.service';

class OpenDisputeDto { @IsUUID() orderId!: string; @IsString() @Length(10, 1000) reason!: string; }
class ResolveDto { @IsIn(['RESOLVED', 'REJECTED']) status!: 'RESOLVED' | 'REJECTED'; @IsString() @Length(5, 1000) resolution!: string; }
class BlockDto { @IsString() @Length(5, 500) reason!: string; }
const uuid = new ParseUUIDPipe();

@Controller('me/disputes')
@UseGuards(SessionGuard)
export class MyDisputesController {
  constructor(private readonly trust: TrustService) {}
  @Get() mine(@Req() req: Request) { return this.trust.myDisputes(req.user!.id); }
  @Post() @UseGuards(UserRateLimit('dispute', 10, 3600))
  open(@Req() req: Request, @Body() dto: OpenDisputeDto) { return this.trust.openDispute(req.user!.id, dto.orderId, dto.reason); }
}

@Controller('admin/trust')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class AdminTrustController {
  constructor(private readonly trust: TrustService) {}
  @Get('disputes') disputes(@Req() req: Request) { return this.trust.disputes(req.user!.id); }
  @Post('disputes/:id') resolve(@Req() req: Request, @Param('id', uuid) id: string, @Body() dto: ResolveDto) { return this.trust.resolveDispute(req.user!.id, id, dto.status, dto.resolution); }
  @Get('signals') signals(@Req() req: Request) { return this.trust.signals(req.user!.id); }
  @Get('ownership') ownership(@Req() req: Request, @Query('q') q?: string) { return this.trust.ownership(req.user!.id, typeof q === 'string' ? q.slice(0, 200) : ''); }
  @Post('devices/:id/block') block(@Req() req: Request, @Param('id', uuid) id: string, @Body() dto: BlockDto) { return this.trust.blockDevice(req.user!.id, id, dto.reason); }
}
