import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { writeAudit } from '../security/audit';
import { assertNotOwnAccount } from '../security/own-account';

const WINDOW_MS = 30 * 86_400_000;
export type Signal = { kind: string; summary: string; subjects: string[] };

/** Disputes, ownership records and activity worth a second look. Nothing here moves money or changes ownership. */
@Injectable()
export class TrustService {
  constructor(private readonly prisma: PrismaService) {}

  private log(actor: string, action: string, type: string, id: string, metadata: Record<string, string | number> = {}) {
    return this.prisma.$transaction((tx) => writeAudit(tx, actor, action, type, id, metadata));
  }

  async openDispute(userId: string, orderId: string, reason: string) {
    const order = await this.prisma.commerceOrder.findFirst({ where: { id: orderId, userId, status: { in: ['PAID', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'PAYMENT_FAILED', 'AWAITING_PAYMENT'] } }, select: { id: true } });
    if (!order) throw new NotFoundException('Order not found.');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const dispute = await tx.dispute.create({ data: { orderId, userId, reason: reason.trim() }, select: { id: true, status: true } });
        await writeAudit(tx, userId, 'DISPUTE_OPENED', 'Dispute', dispute.id, { orderId });
        return dispute;
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('There is already an open dispute for this order.');
      throw error;
    }
  }

  myDisputes(userId: string) {
    return this.prisma.dispute.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, orderId: true, reason: true, status: true, resolution: true, createdAt: true } });
  }

  async disputes(actor: string) {
    const rows = await this.prisma.dispute.findMany({ orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: 200, include: { user: { select: { email: true } }, order: { select: { orderNumber: true, status: true } } } });
    await this.log(actor, 'DISPUTES_VIEWED', 'Dispute', 'list', { count: rows.length });
    return rows.map((d) => ({ id: d.id, orderId: d.orderId, orderNumber: d.order.orderNumber, orderStatus: d.order.status, email: d.user.email, reason: d.reason, status: d.status, resolution: d.resolution, createdAt: d.createdAt }));
  }

  async resolveDispute(actor: string, id: string, status: 'RESOLVED' | 'REJECTED', resolution: string) {
    return this.prisma.$transaction(async (tx) => {
      const dispute = await tx.dispute.findUnique({ where: { id }, include: { order: { select: { items: { select: { authorUserId: true } } } } } });
      if (!dispute) throw new NotFoundException('Dispute not found.');
      assertNotOwnAccount(actor, dispute.userId, ...dispute.order.items.map((i) => i.authorUserId));
      const changed = await tx.dispute.updateMany({ where: { id, status: 'OPEN' }, data: { status, resolution: resolution.trim(), resolvedById: actor, resolvedAt: new Date() } });
      if (!changed.count) throw new ConflictException('This dispute is already closed.');
      await writeAudit(tx, actor, `DISPUTE_${status}`, 'Dispute', id, { resolution: resolution.trim() });
      await tx.notification.create({ data: { userId: dispute.userId, type: 'SYSTEM', title: `Dispute ${status.toLowerCase()}`, message: resolution.trim(), href: '/me/wallet/orders', emailStatus: 'PENDING', emailNextAttemptAt: new Date() } });
      return { id, status };
    });
  }

  /** Simple counts over recent records. Each is a reason to look, not proof of anything. */
  async signals(actor: string): Promise<Signal[]> {
    const since = new Date(Date.now() - WINDOW_MS);
    const [shortfalls, flagged, refunds, sales, failed, devices] = await Promise.all([
      this.prisma.auditLog.findMany({ where: { action: 'REFUND_COIN_SHORTFALL', createdAt: { gte: since } }, take: 100 }),
      this.prisma.commerceOrder.findMany({ where: { status: 'PAID', failureReason: { not: null }, createdAt: { gte: since } }, select: { orderNumber: true, userId: true, failureReason: true }, take: 100 }),
      this.prisma.commerceOrder.groupBy({ by: ['userId'], where: { status: { in: ['REFUNDED', 'PARTIALLY_REFUNDED'] }, updatedAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.transferRequest.findMany({ where: { settledAt: { gte: since } }, select: { sellerUserId: true, buyerUserId: true }, take: 5000 }),
      this.prisma.coinWithdrawal.findMany({ where: { status: 'FAILED', updatedAt: { gte: since } }, select: { id: true, userId: true, reason: true }, take: 100 }),
      this.prisma.offlineLicence.groupBy({ by: ['userId', 'publicationId'], where: { revokedAt: null, expiresAt: { gt: new Date() } }, _count: { _all: true } }),
    ]);
    const signals: Signal[] = [];
    for (const s of shortfalls) signals.push({ kind: 'Coins already spent before a refund', summary: `Order ${s.resourceId}`, subjects: [] });
    for (const o of flagged) signals.push({ kind: 'Money taken without normal delivery', summary: `${o.orderNumber}: ${o.failureReason}`, subjects: [o.userId] });
    for (const r of refunds) if (r._count._all >= 3) signals.push({ kind: 'Repeated refunds', summary: `${r._count._all} refunded orders in 30 days`, subjects: [r.userId] });
    const pairs = new Map<string, { count: number; ways: Set<string>; users: [string, string] }>();
    for (const s of sales) {
      const users = [s.sellerUserId, s.buyerUserId].sort() as [string, string];
      const pair = pairs.get(users.join()) ?? { count: 0, ways: new Set<string>(), users };
      pair.count++; pair.ways.add(s.sellerUserId);
      pairs.set(users.join(), pair);
    }
    for (const p of pairs.values()) {
      if (p.count >= 3 || p.ways.size > 1) signals.push({ kind: p.ways.size > 1 ? 'Resales going both ways' : 'Repeated resales between two accounts', summary: `${p.count} resales in 30 days`, subjects: p.users });
    }
    for (const w of failed) signals.push({ kind: 'Failed payout', summary: w.reason ?? w.id, subjects: [w.userId] });
    for (const d of devices) if (d._count._all > 3) signals.push({ kind: 'One book on many devices', summary: `${d._count._all} offline devices`, subjects: [d.userId] });

    const ids = [...new Set(signals.flatMap((s) => s.subjects))];
    const emails = new Map((await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
    await this.log(actor, 'SUSPICIOUS_ACTIVITY_VIEWED', 'Signal', 'list', { count: signals.length });
    return signals.map((s) => ({ ...s, subjects: s.subjects.map((id) => emails.get(id) ?? id) }));
  }

  /** Who holds which book, how they got it, and which devices keep a copy. Search by full email or part of a title. */
  async ownership(actor: string, query: string) {
    const q = query.trim();
    if (q.length < 3) return [];
    const where = q.includes('@') ? { user: { email: q.toLowerCase() } } : { publication: { title: { contains: q, mode: 'insensitive' as const } } };
    const rows = await this.prisma.entitlement.findMany({
      where, orderBy: { updatedAt: 'desc' }, take: 50,
      include: { user: { select: { email: true } }, publication: { select: { title: true } }, sourceOrder: { select: { orderNumber: true } }, history: { orderBy: { createdAt: 'asc' }, take: 100, select: { action: true, reason: true, createdAt: true } } },
    });
    const devices = await this.prisma.offlineLicence.findMany({ where: { OR: rows.map((r) => ({ userId: r.userId, publicationId: r.publicationId })) }, orderBy: { renewedAt: 'desc' } });
    await this.log(actor, 'OWNERSHIP_VIEWED', 'Entitlement', 'search', { query: q, results: rows.length });
    return rows.map((r) => ({
      id: r.id, email: r.user.email, title: r.publication.title, status: r.status, sourceType: r.sourceType, grantedAt: r.grantedAt, orderNumber: r.sourceOrder?.orderNumber ?? null,
      history: r.history,
      devices: rows.length ? devices.filter((d) => d.userId === r.userId && d.publicationId === r.publicationId).map((d) => ({ id: d.id, name: d.deviceName, platform: d.platform, expiresAt: d.expiresAt, revokedBy: d.revokedBy })) : [],
    }));
  }

  async blockDevice(actor: string, licenceId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const licence = await tx.offlineLicence.findUnique({ where: { id: licenceId } });
      if (!licence) throw new NotFoundException('Offline licence not found.');
      assertNotOwnAccount(actor, licence.userId);
      await tx.offlineLicence.update({ where: { id: licenceId }, data: { revokedAt: new Date(), revokedBy: 'ADMIN' } });
      await writeAudit(tx, actor, 'OFFLINE_LICENCE_REVOKED', 'OfflineLicence', licenceId, { reason: reason.trim() });
      return { id: licenceId, revoked: true };
    });
  }
}
