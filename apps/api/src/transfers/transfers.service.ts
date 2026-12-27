import { getSplits } from '../payments/split-settings';
import { randomBytes } from 'node:crypto';
import { latestPolicy, platformRules, policyError, royaltyFor } from './policy-store';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { resaleConfig } from './resale';

@Injectable()
export class TransfersService {
  constructor(private readonly prisma: PrismaService) {}

  async browse() {
    if (!resaleConfig(process.env)) return [];
    const now = new Date();
    const db = this.prisma as any;
    const rows = await db.transferListing.findMany({
      where: { expiresAt: { gt: now }, OR: [{ status: 'LISTED' }, { status: 'AWAITING_PAYMENT', reservedUntil: { lt: now } }] },
      orderBy: { createdAt: 'desc' }, take: 100,
    });
    // TransferListing has no Prisma relation to Publication, so eligibility is a second query.
    const eligible = await this.prisma.publication.findMany({
      where: { id: { in: rows.map((x: any) => x.publicationId) }, status: 'PUBLISHED', publishedLicence: { status: 'APPROVED', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], rights: { some: { rightType: 'RESALE', allowed: true } } } },
      select: { id: true, title: true, slug: true },
    });
    const byId = new Map(eligible.map((p) => [p.id, p]));
    return rows.filter((x: any) => byId.has(x.publicationId)).map((x: any) => ({ id: x.id, publicationId: x.publicationId, title: byId.get(x.publicationId)!.title, slug: byId.get(x.publicationId)!.slug, priceMinor: x.askingPriceMinor.toString(), currency: x.currency, expiresAt: x.expiresAt }));
  }

  async myListings(userId: string) {
    const rows = await (this.prisma as any).transferListing.findMany({ where: { sellerUserId: userId, status: { in: ['LISTED', 'AWAITING_PAYMENT'] }, expiresAt: { gt: new Date() } }, take: 100 });
    return rows.map((x: any) => ({ id: x.id, entitlementId: x.entitlementId, status: x.status, priceMinor: x.askingPriceMinor.toString(), couponCode: x.couponCode }));
  }

  async byCoupon(code: string) {
    const x = await (this.prisma as any).transferListing.findFirst({ where: { couponCode: code.trim().toUpperCase(), status: 'LISTED', expiresAt: { gt: new Date() } }, include: { publication: { select: { title: true } } } });
    if (!x) throw new NotFoundException('That coupon code is not valid any more.');
    return { id: x.id, title: x.publication.title, priceMinor: x.askingPriceMinor.toString() };
  }

  async createListing(userId: string, entitlementId: string, priceMinor: string) {
    if (!/^\d{1,12}$/.test(priceMinor) || BigInt(priceMinor) < 100n) throw new BadRequestException('The price must be a whole number of paise, at least 100 (₹1).');
    if (!resaleConfig(process.env)) throw new ForbiddenException('Resale is not enabled.');
    return this.prisma.$transaction(async (tx) => {
      const e = await tx.entitlement.findFirst({ where: { id: entitlementId, userId }, include: { publication: { include: { publishedLicence: { include: { rights: true } } } } } });
      if (!e || e.status !== 'ACTIVE' || (e.expiresAt && e.expiresAt <= new Date())) throw new ForbiddenException('An active entitlement is required.');
      if (!['PURCHASE', 'TRANSFER'].includes(e.sourceType)) throw new ForbiddenException('Only purchased copies can be resold.');
      const p = e.publication; const l = p.publishedLicence; const now = new Date();
      if (p.status !== 'PUBLISHED' || !l || l.status !== 'APPROVED' || (l.validFrom && l.validFrom > now) || (l.expiresAt && l.expiresAt <= now) || l.publicationVersionId !== p.publishedVersionId) throw new ForbiddenException('The publication does not have a current approved licence.');
      if (!l.rights.some((r) => r.rightType === 'RESALE' && r.allowed)) throw new ForbiddenException('The current licence does not permit resale.');
      if (p.creatorId === userId) throw new ForbiddenException('Authors cannot resell their own publication entitlement.');
      await royaltyFor(tx, p.id, BigInt(priceMinor), resaleConfig(process.env)!).catch((err: Error) => { throw new ForbiddenException(err.message); });
      // Lapsed listings must not block a new one.
      await (tx as any).transferListing.updateMany({ where: { entitlementId, status: { in: ['LISTED', 'REQUESTED', 'AWAITING_PAYMENT'] }, expiresAt: { lte: now } }, data: { status: 'EXPIRED', reservedUntil: null } });
      const existing = await (tx as any).transferListing.findFirst({ where: { entitlementId, status: { in: ['LISTED', 'REQUESTED', 'AWAITING_PAYMENT'] } } });
      if (existing) throw new ConflictException('This entitlement already has an active transfer listing.');
      const listing = await (tx as any).transferListing.create({ data: { couponCode: randomBytes(6).toString('hex').toUpperCase(), entitlementId, sellerUserId: userId, publicationId: p.id, askingPriceMinor: BigInt(priceMinor), currency: p.currency ?? 'INR', expiresAt: new Date(Date.now() + 7 * 86400000) } });
      await tx.entitlementHistory.create({ data: { entitlementId, actorUserId: userId, action: 'TRANSFER_LISTED', reason: 'Owner created a resale listing.', metadata: { listingId: listing.id } } });
      return { id: listing.id, status: listing.status, expiresAt: listing.expiresAt };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async savePolicy(userId: string, publicationId: string, dto: { enabled: boolean; fixedPriceMinor?: string; minPriceMinor: string; maxPriceMinor: string; authorRoyaltyBps: number }) {
    const config = resaleConfig(process.env);
    if (!config) throw new ForbiddenException('Resale is not enabled.');
    return this.prisma.$transaction(async (tx) => {
      const db = tx as any;
      if (!(await db.publication.findFirst({ where: { id: publicationId, creatorId: userId } }))) throw new ForbiddenException('Only the author can set this policy.');
      const data = { enabled: dto.enabled, fixedPriceMinor: dto.fixedPriceMinor ? BigInt(dto.fixedPriceMinor) : null, minPriceMinor: BigInt(dto.minPriceMinor), maxPriceMinor: BigInt(dto.maxPriceMinor), authorRoyaltyBps: dto.authorRoyaltyBps, maxResales: null };
      const bad = policyError(data, platformRules(config.platformFeeBps));
      if (bad) throw new BadRequestException(bad);
      const last = await latestPolicy(db, publicationId);
      const saved = await db.resalePolicyVersion.create({ data: { ...data, publicationId, version: (last?.version ?? 0) + 1 } });
      return { version: saved.version };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async wallet(userId: string) {
    const db = this.prisma as any;
    const [sum, entries] = await Promise.all([
      db.walletEntry.aggregate({ where: { userId, category: 'REWARD' }, _sum: { amountMinor: true } }),
      db.walletEntry.findMany({ where: { userId, category: 'REWARD' }, orderBy: { createdAt: 'desc' }, take: 50 }),
    ]);
    return { balanceMinor: String(sum._sum.amountMinor ?? 0n), entries: entries.map((e: any) => ({ id: e.id, amountMinor: String(e.amountMinor), reason: e.reason, createdAt: e.createdAt })) };
  }

  async getPolicy(userId: string, publicationId: string) {
    if (!(await this.prisma.publication.findFirst({ where: { id: publicationId, creatorId: userId } }))) throw new ForbiddenException('Only the author can view this policy.');
    const p = await latestPolicy(this.prisma, publicationId);
    return { split: getSplits(), policy: p && { version: p.version, enabled: p.enabled, fixedPriceMinor: p.fixedPriceMinor?.toString() ?? null, minPriceMinor: p.minPriceMinor.toString(), maxPriceMinor: p.maxPriceMinor.toString(), authorRoyaltyBps: p.authorRoyaltyBps } };
  }

  async history(userId: string) {
    const db = this.prisma as any;
    const rows = await db.transferRequest.findMany({ where: { status: 'SETTLED', OR: [{ sellerUserId: userId }, { buyerUserId: userId }] }, orderBy: { settledAt: 'desc' }, take: 50 });
    const books = await this.prisma.publication.findMany({ where: { id: { in: rows.map((r: any) => r.publicationId) } }, select: { id: true, title: true } });
    return rows.map((r: any) => ({ id: r.id, title: books.find((b) => b.id === r.publicationId)?.title ?? 'Unknown book', role: r.sellerUserId === userId ? 'Sold' : 'Bought', amountMinor: String(r.amountMinor), settledAt: r.settledAt }));
  }

  async earnings(userId: string) {
    const rows = await (this.prisma as any).transferSettlement.groupBy({ by: ['status'], where: { sellerUserId: userId }, _sum: { sellerProceedsMinor: true } });
    return rows.map((r: any) => ({ status: r.status, amountMinor: String(r._sum.sellerProceedsMinor ?? 0) }));
  }

  async cancelListing(userId: string, listingId: string) {
    return this.prisma.$transaction(async (tx) => {
      const listing = await (tx as any).transferListing.findUnique({ where: { id: listingId } });
      if (!listing) throw new NotFoundException('Listing not found.');
      if (listing.sellerUserId !== userId) throw new ForbiddenException();
      const lapsed = listing.status === 'REQUESTED' || (listing.status === 'AWAITING_PAYMENT' && (!listing.reservedUntil || listing.reservedUntil < new Date()));
      if (listing.status !== 'LISTED' && !lapsed) throw new ConflictException('A buyer is paying for this listing. Try again after the reservation ends.');
      await (tx as any).transferRequest.updateMany({ where: { listingId, status: { in: ['REQUESTED', 'AWAITING_PAYMENT'] } }, data: { status: 'CANCELLED' } });
      await (tx as any).transferListing.update({ where: { id: listingId }, data: { status: 'CANCELLED' } });
      return { id: listingId, status: 'CANCELLED' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
