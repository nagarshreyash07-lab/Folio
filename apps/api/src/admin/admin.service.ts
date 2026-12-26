import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma, AccountStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async overview() {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [users, activeUsers, suspendedUsers, authors, publications, published, orders, paidOrders, pendingReviews, openReviewReports, openUserReports, pendingWebhooks, failedEmails, revenue, commission, royalties, payouts, recentOrders, recentPublications] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { status: 'ACTIVE' } }),
      this.prisma.user.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.userRole.count({ where: { role: { name: 'AUTHOR' } } }),
      this.prisma.publication.count(),
      this.prisma.publication.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.commerceOrder.count(),
      this.prisma.commerceOrder.count({ where: { status: 'PAID' } }),
      (this.prisma as any).publicationReview.count({ where: { status: 'PUBLISHED' } }),
      (this.prisma as any).reviewReport.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
      (this.prisma as any).userReport.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
      this.prisma.paymentWebhookEvent.count({ where: { status: { in: ['RECEIVED', 'FAILED'] } } }),
      (this.prisma as any).notification.count({ where: { emailStatus: 'FAILED', createdAt: { gte: since } } }),
      this.prisma.commerceOrder.aggregate({ where: { status: 'PAID', paidAt: { gte: since } }, _sum: { subtotalMinor: true } }),
      this.prisma.commerceOrder.aggregate({ where: { status: 'PAID', paidAt: { gte: since } }, _sum: { platformCommissionMinor: true } }),
      this.prisma.royalty.aggregate({ where: { createdAt: { gte: since } }, _sum: { netMinor: true } }),
      this.prisma.payout.aggregate({ where: { createdAt: { gte: since }, status: 'PAID' }, _sum: { amountMinor: true } }),
      this.prisma.commerceOrder.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, orderNumber: true, status: true, subtotalMinor: true, currency: true, createdAt: true, paidAt: true, user: { select: { email: true } } } }),
      this.prisma.publication.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, title: true, status: true, createdAt: true, creator: { select: { email: true } } } }),
    ]);
    return {
      generatedAt: new Date().toISOString(), period: 'LAST_30_DAYS',
      counts: { users, activeUsers, suspendedUsers, authors, publications, published, orders, paidOrders, reviews: pendingReviews, openReviewReports, openUserReports, pendingWebhooks, failedEmails },
      finance: { currency: 'INR', grossSalesMinor: (revenue._sum.subtotalMinor ?? 0n).toString(), platformCommissionMinor: (commission._sum.platformCommissionMinor ?? 0n).toString(), authorRoyaltiesMinor: (royalties._sum.netMinor ?? 0n).toString(), paidOutMinor: (payouts._sum.amountMinor ?? 0n).toString() },
      recentOrders: recentOrders.map(x => ({ ...x, subtotalMinor: x.subtotalMinor.toString() })), recentPublications,
    };
  }

  async listUsers(page = 1, search = '') {
    const p = Math.max(1, Math.min(500, Number(page) || 1));
    const q = search.trim().slice(0, 100);
    const where: Prisma.UserWhereInput = q ? { OR: [{ email: { contains: q, mode: 'insensitive' } }, { profile: { displayName: { contains: q, mode: 'insensitive' } } }] } : {};
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (p - 1) * 25, take: 25, select: { id: true, email: true, status: true, emailVerifiedAt: true, createdAt: true, profile: { select: { displayName: true } }, userRoles: { select: { role: { select: { name: true } } } }, _count: { select: { publications: true, entitlements: true } } } }),
      this.prisma.user.count({ where }),
    ]);
    return { items: items.map(u => ({ ...u, roles: u.userRoles.map(r => r.role.name), userRoles: undefined })), total, page: p, pageSize: 25 };
  }

  async updateUserStatus(actorId: string, targetId: string, status: 'ACTIVE' | 'SUSPENDED', reason: string) {
    if (actorId === targetId) throw new ForbiddenException('Administrators cannot change their own account status.');
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, include: { userRoles: { include: { role: true } } } });
    if (!target) throw new NotFoundException('User not found.');
    if (target.userRoles.some(r => ['ADMINISTRATOR', 'SUPER_ADMINISTRATOR'].includes(r.role.name))) throw new ForbiddenException('Privileged accounts require a separate controlled operator process.');
    if (target.status === 'DELETED' || target.status === 'DELETION_REQUESTED' || target.status === 'PENDING_VERIFICATION') throw new BadRequestException('This account state cannot be changed through this action.');
    const updated = await this.prisma.$transaction(async tx => {
      const user = await tx.user.update({ where: { id: targetId }, data: { status: status as AccountStatus } });
      if (status === 'SUSPENDED') await tx.userSession.updateMany({ where: { userId: targetId, revokedAt: null }, data: { revokedAt: new Date() } });
      const event = { actorUserId: actorId, action: status === 'SUSPENDED' ? 'ADMIN_USER_SUSPENDED' : 'ADMIN_USER_REACTIVATED', resourceType: 'User', resourceId: targetId, reason: reason.trim(), metadata: { previousStatus: target.status, status, reason: reason.trim() } };
      await tx.$queryRaw`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(905032851)
  )
  SELECT 1::int AS locked FROM lock_result
`;
      const previous = await tx.auditLog.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { entryHash: true } });
      const hashEvent = { actorUserId: actorId, action: event.action, resourceType: 'User', resourceId: targetId, metadata: event.metadata, at: new Date().toISOString() };
      const entryHash = createHash('sha256').update(`${previous?.entryHash ?? ''}\n${JSON.stringify(hashEvent)}`).digest('hex');
      await tx.auditLog.create({ data: { actorUserId: actorId, action: event.action, resourceType: 'User', resourceId: targetId, reason: reason.trim(), metadata: event.metadata, previousHash: previous?.entryHash ?? null, entryHash } });
      return user;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return { id: updated.id, email: updated.email, status: updated.status };
  }

  async setAdministrator(actorId: string, targetId: string, admin: boolean) {
    if (actorId === targetId) throw new ForbiddenException('You cannot change your own administrator role.');
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { status: true, emailVerifiedAt: true } });
    if (!target) throw new NotFoundException('User not found.');
    if (admin && (target.status !== 'ACTIVE' || !target.emailVerifiedAt)) throw new BadRequestException('Only an active, verified account can become an administrator.');
    await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.upsert({ where: { name: 'ADMINISTRATOR' }, create: { name: 'ADMINISTRATOR', description: 'Platform operations administrator.' }, update: {}, select: { id: true } });
      if (admin) await tx.userRole.upsert({ where: { userId_roleId: { userId: targetId, roleId: role.id } }, create: { userId: targetId, roleId: role.id }, update: {} });
      else await tx.userRole.deleteMany({ where: { userId: targetId, roleId: role.id } });
      const action = admin ? 'ADMIN_ROLE_GRANTED' : 'ADMIN_ROLE_REMOVED';
      await tx.$queryRaw`
  WITH lock_result AS MATERIALIZED (
    SELECT pg_advisory_xact_lock(905032851)
  )
  SELECT 1::int AS locked FROM lock_result
`;
      const previous = await tx.auditLog.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { entryHash: true } });
      const event = { actorUserId: actorId, action, resourceType: 'User', resourceId: targetId, metadata: { admin } };
      const entryHash = createHash('sha256').update(`${previous?.entryHash ?? ''}\n${JSON.stringify({ ...event, at: new Date().toISOString() })}`).digest('hex');
      await tx.auditLog.create({ data: { ...event, previousHash: previous?.entryHash ?? null, entryHash } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return { id: targetId, admin };
  }

  async audit(page = 1) {
    const p = Math.max(1, Math.min(500, Number(page) || 1));
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (p - 1) * 30, take: 30, select: { id: true, actorUserId: true, action: true, resourceType: true, resourceId: true, reason: true, metadata: true, previousHash: true, entryHash: true, createdAt: true } }),
      this.prisma.auditLog.count(),
    ]);
    return { items, total, page: p, pageSize: 30 };
  }
}
