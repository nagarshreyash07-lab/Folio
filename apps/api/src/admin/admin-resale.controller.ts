import { AuthRateLimitGuard } from '../security/auth-rate-limit.guard';
import { Body, ConflictException, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { PrismaService } from '../database/prisma.service';

class RemoveListingDto { @IsString() @MinLength(5) @MaxLength(500) reason!: string; }

@Controller('admin/resale')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class AdminResaleController {
  constructor(private readonly prisma: PrismaService) {}

  /** Only unreserved listings can be removed, so an in-progress payment is never interrupted. */
  @UseGuards(AuthRateLimitGuard)
  @Post('listings/:id/remove')
  async remove(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RemoveListingDto) {
    return this.prisma.$transaction(async (tx) => {
      const db = tx as any;
      const changed = await db.transferListing.updateMany({ where: { id, status: 'LISTED' }, data: { status: 'CANCELLED' } });
      if (changed.count !== 1) throw new ConflictException('Only an open listing can be removed.');
      await db.transferAudit.create({ data: { transferId: id, actorUserId: req.user!.id, action: 'ADMIN_LISTING_REMOVED', reason: dto.reason } });
      return { id, status: 'CANCELLED' };
    });
  }

  @Get() async overview() {
    const db = this.prisma as any;
    const recent = { orderBy: { createdAt: 'desc' }, take: 100 };
    const [listings, coins] = await Promise.all([db.transferListing.findMany(recent), db.walletEntry.findMany(recent)]);
    return {
      listings: listings.map((l: any) => ({ id: l.id, status: l.status, amountMinor: String(l.askingPriceMinor), userId: l.sellerUserId, createdAt: l.createdAt })),
      coins: coins.map((c: any) => ({ id: c.id, status: c.reason, amountMinor: String(c.amountMinor), userId: c.userId, createdAt: c.createdAt })),
    };
  }
}
