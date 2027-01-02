import { AuthRateLimitGuard } from '../security/auth-rate-limit.guard';
import { Body, ConflictException, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { assertNotOwnAccount } from '../security/own-account';
import { PrismaService } from '../database/prisma.service';

class RemoveListingDto { @IsString() @MinLength(5) @MaxLength(500) reason!: string; }

class PayoutDto { @Matches(/^\d{1,12}$/) amountMinor!: string; @IsString() @MinLength(4) @MaxLength(100) reference!: string; }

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

  @Get('authors') async authors() {
    const db = this.prisma as any;
    const rows = await db.royalty.findMany({ where: { status: { not: 'REVERSED' } }, select: { id: true, authorUserId: true, netMinor: true, status: true } });
    const totals = new Map<string, { earned: bigint; owed: bigint; awaiting: bigint; awaitingIds: string[] }>();
    for (const r of rows) {
      const t = totals.get(r.authorUserId) ?? { earned: 0n, owed: 0n, awaiting: 0n, awaitingIds: [] };
      t.earned += r.netMinor;
      // Only reviewed (PAYABLE) royalty can be paid.
      if (r.status === 'PAYABLE') t.owed += r.netMinor;
      if (r.status === 'ACCRUED' && r.netMinor > 0n) { t.awaiting += r.netMinor; t.awaitingIds.push(r.id); }
      totals.set(r.authorUserId, t);
    }
    const users = await db.user.findMany({ where: { id: { in: [...totals.keys()] } }, select: { id: true, email: true } });
    return [...totals].map(([authorUserId, t]) => ({ authorUserId, email: users.find((u: any) => u.id === authorUserId)?.email, earnedMinor: String(t.earned), owedMinor: String(t.owed), awaitingMinor: String(t.awaiting), awaitingIds: t.awaitingIds }));
  }

  /** Records a bank transfer the admin has already made. No money moves here. */
  @Post('authors/:id/paid') async paid(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: PayoutDto) {
    assertNotOwnAccount(req.user!.id, id);
    return this.prisma.$transaction(async (tx) => {
      const db = tx as any;
      const open = await db.royalty.findMany({ where: { authorUserId: id, status: 'PAYABLE' }, select: { id: true, netMinor: true, orderItem: { select: { order: { select: { refunds: { where: { OR: [{ status: { in: ['SUBMISSION_UNKNOWN', 'PENDING'] } }, { status: 'PROCESSED', settledAt: null }] }, select: { id: true } } } } } } } });
      if (open.some((r: any) => r.orderItem.order.refunds.length)) throw new ConflictException('A sale has an unresolved refund. Reconcile it before paying.');
      const owed: bigint = open.reduce((sum: bigint, r: any) => sum + r.netMinor, 0n);
      if (owed <= 0n || BigInt(dto.amountMinor) !== owed) throw new ConflictException('The amount owed has changed. Reload before paying.');
      const marked = await db.royalty.updateMany({ where: { id: { in: open.map((r: any) => r.id) }, status: 'PAYABLE' }, data: { status: 'PAID' } });
      if (marked.count !== open.length) throw new ConflictException('The amount owed has changed. Reload before paying.');
      await db.authorPayout.create({ data: { authorUserId: id, paidById: req.user!.id, amountMinor: owed, reference: dto.reference } });
      return { ok: true };
    }, { isolationLevel: 'Serializable' });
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
