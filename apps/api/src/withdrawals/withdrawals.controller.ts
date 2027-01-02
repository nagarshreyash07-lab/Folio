import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsString, IsUUID, Length, Matches } from 'class-validator';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRateLimit } from '../security/user-rate-limit.guard';
import { WithdrawalsService } from './withdrawals.service';

class RequestDto { @Matches(/^\d{1,12}$/) amountMinor!: string; @IsString() @Length(5, 120) upiId!: string; @IsUUID() idempotencyKey!: string; }
class ReasonDto { @IsString() @Length(5, 500) reason!: string; }
class PaidDto { @IsString() @Length(4, 120) externalReference!: string; }
class CoinSettingsDto { @IsBoolean() withdrawSellerCoins!: boolean; @IsBoolean() withdrawBuyerRewardCoins!: boolean; @IsString() @Length(5, 500) reason!: string; }

const id = new ParseUUIDPipe();

@Controller('me/withdrawals')
@UseGuards(SessionGuard)
export class MyWithdrawalsController {
  constructor(private readonly withdrawals: WithdrawalsService) {}
  @Get() mine(@Req() req: Request) { return this.withdrawals.mine(req.user!.id); }
  @UseGuards(UserRateLimit('withdrawal', 10, 3600)) @Post() request(@Req() req: Request, @Body() dto: RequestDto) { return this.withdrawals.request(req.user!.id, dto); }
  @Post(':id/cancel') cancel(@Req() req: Request, @Param('id', id) w: string) { return this.withdrawals.cancel(req.user!.id, w); }
}

@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class AdminWithdrawalsController {
  constructor(private readonly withdrawals: WithdrawalsService) {}
  @Get('coin-settings') settings() { return this.withdrawals.settings(); }
  @Post('coin-settings') @Roles('SUPER_ADMINISTRATOR') save(@Req() req: Request, @Body() dto: CoinSettingsDto) { return this.withdrawals.saveSettings(req.user!.id, { withdrawSellerCoins: dto.withdrawSellerCoins, withdrawBuyerRewardCoins: dto.withdrawBuyerRewardCoins }, dto.reason); }
  @Get('withdrawals') list(@Req() req: Request) { return this.withdrawals.adminList(req.user!.id); }
  @Post('withdrawals/:id/approve') approve(@Req() req: Request, @Param('id', id) w: string) { return this.withdrawals.approve(req.user!.id, w); }
  @Post('withdrawals/:id/reject') reject(@Req() req: Request, @Param('id', id) w: string, @Body() dto: ReasonDto) { return this.withdrawals.reject(req.user!.id, w, dto.reason); }
  @Post('withdrawals/:id/paid') paid(@Req() req: Request, @Param('id', id) w: string, @Body() dto: PaidDto) { return this.withdrawals.markPaid(req.user!.id, w, dto.externalReference); }
  @Post('withdrawals/:id/failed') failed(@Req() req: Request, @Param('id', id) w: string, @Body() dto: ReasonDto) { return this.withdrawals.markFailed(req.user!.id, w, dto.reason); }
}
