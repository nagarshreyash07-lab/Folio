import { UserRateLimit } from '../security/user-rate-limit.guard';
import { AuthRateLimitGuard } from '../security/auth-rate-limit.guard';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { TransfersService } from './transfers.service';
class CreateTransferListingDto { @IsUUID() entitlementId!: string; @Matches(/^\d{1,12}$/) priceMinor!: string; }
class SavePolicyDto {
  @IsBoolean() enabled!: boolean;
  @IsOptional() @Matches(/^\d{1,12}$/) fixedPriceMinor?: string;
  @Matches(/^\d{1,12}$/) minPriceMinor!: string;
  @Matches(/^\d{1,12}$/) maxPriceMinor!: string;
  @IsInt() @Min(0) @Max(10000) authorRoyaltyBps!: number;
}
@Controller('transfers')
export class TransferBrowseController {
  constructor(private readonly transfers: TransfersService) {}
  @Get('listings') browse() { return this.transfers.browse(); }
}
@Controller('me/transfers')
@UseGuards(SessionGuard)
export class MyTransfersController {
  constructor(private readonly transfers: TransfersService) {}
  @Get('listings') mine(@Req() req: Request) { return this.transfers.myListings(req.user!.id); }
  @UseGuards(AuthRateLimitGuard) @Post('listings') create(@Req() req: Request, @Body() dto: CreateTransferListingDto) { return this.transfers.createListing(req.user!.id, dto.entitlementId, dto.priceMinor); }
  @UseGuards(AuthRateLimitGuard) @Post('policies/:publicationId') policy(@Req() req: Request, @Param('publicationId', new ParseUUIDPipe()) id: string, @Body() dto: SavePolicyDto) { return this.transfers.savePolicy(req.user!.id, id, dto); }
  @UseGuards(UserRateLimit('coupon', 20, 900)) @Get('coupons/:code') coupon(@Param('code') code: string) { return this.transfers.byCoupon(code); }
  @Get('wallet') wallet(@Req() req: Request) { return this.transfers.wallet(req.user!.id); }
  @Get('policies/:publicationId') getPolicy(@Req() req: Request, @Param('publicationId', new ParseUUIDPipe()) id: string) { return this.transfers.getPolicy(req.user!.id, id); }
  @Get('history') history(@Req() req: Request) { return this.transfers.history(req.user!.id); }
  @Get('earnings') earnings(@Req() req: Request) { return this.transfers.earnings(req.user!.id); }
  @Post('listings/:id/cancel') cancel(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) { return this.transfers.cancelListing(req.user!.id, id); }
}
