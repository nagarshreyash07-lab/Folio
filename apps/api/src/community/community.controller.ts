import { UserRateLimit } from '../security/user-rate-limit.guard';
import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CommunityService } from './community.service';

class ReviewDto { @IsUUID() entitlementId!: string; @IsInt() @Min(1) @Max(5) rating!: number; @IsOptional() @IsString() @MaxLength(120) title?: string; @IsString() @MinLength(20) @MaxLength(4000) body!: string; }
class TextDto { @IsString() @MinLength(5) @MaxLength(2000) response!: string; }
class ReportDto { @IsString() @MinLength(3) @MaxLength(60) reason!: string; @IsOptional() @IsString() @MaxLength(1000) details?: string; }
class ModerateReviewDto { @IsIn(['HIDE','REMOVE','RESTORE']) action!: 'HIDE'|'REMOVE'|'RESTORE'; @IsString() @MinLength(5) @MaxLength(1000) reason!: string; }
class ResolveUserReportDto { @IsIn(['DISMISSED','ACTIONED']) status!: 'DISMISSED'|'ACTIONED'; @IsString() @MinLength(5) @MaxLength(1000) reason!: string; }
@Controller('publications/:publicationId/reviews')
export class PublicReviewsController {
  constructor(private readonly community: CommunityService) {}
  @Get() list(@Param('publicationId', new ParseUUIDPipe()) id: string, @Query('page') page = '1') { const n = Math.max(1, Math.min(10000, Number(page) || 1)); return this.community.reviews(id, n); }
}
@Controller('me/reviews')
@UseGuards(SessionGuard)
export class MyReviewsController {
  constructor(private readonly community: CommunityService) {}
  @UseGuards(UserRateLimit('review', 10, 3600)) @Post(':publicationId') create(@Req() req: Request, @Param('publicationId', new ParseUUIDPipe()) id: string, @Body() dto: ReviewDto) { return this.community.submitReview(req.user!.id, id, dto); }
  @UseGuards(UserRateLimit('review-response', 20, 3600)) @Post(':reviewId/response') respond(@Req() req: Request, @Param('reviewId', new ParseUUIDPipe()) id: string, @Body() dto: TextDto) { return this.community.respond(req.user!.id, id, dto.response); }
  @UseGuards(UserRateLimit('report', 10, 3600)) @Post(':reviewId/report') report(@Req() req: Request, @Param('reviewId', new ParseUUIDPipe()) id: string, @Body() dto: ReportDto) { return this.community.reportReview(req.user!.id, id, dto.reason, dto.details); }
}
@Controller('me/reports/users')
@UseGuards(SessionGuard)
export class UserReportsController {
  constructor(private readonly community: CommunityService) {}
  @UseGuards(UserRateLimit('report', 10, 3600)) @Post(':userId') report(@Req() req: Request, @Param('userId', new ParseUUIDPipe()) id: string, @Body() dto: ReportDto) { return this.community.reportUser(req.user!.id, id, dto.reason, dto.details); }
}
@Controller('admin/moderation')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class ModerationController {
  constructor(private readonly community: CommunityService) {}
  @Get('queue') queue() { return this.community.moderationQueue(); }
  @Post('reviews/:reviewId') moderate(@Req() req: Request, @Param('reviewId', new ParseUUIDPipe()) id: string, @Body() dto: ModerateReviewDto) { return this.community.moderateReview(req.user!.id, id, dto.action, dto.reason); }
  @Post('user-reports/:reportId/resolve') resolve(@Req() req: Request, @Param('reportId', new ParseUUIDPipe()) id: string, @Body() dto: ResolveUserReportDto) { return this.community.resolveUserReport(req.user!.id, id, dto.status, dto.reason); }
}
