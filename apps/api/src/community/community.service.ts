import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

const clean = (value: string) => value.replace(/<[^>]*>/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
@Injectable()
export class CommunityService {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  async reviews(publicationId: string, page = 1) {
    const publication = await this.prisma.publication.findFirst({ where: { id: publicationId, status: 'PUBLISHED' }, select: { id: true } });
    if (!publication) throw new NotFoundException('Publication not found.');
    const where = { publicationId, status: 'PUBLISHED' };
    const [items, aggregate, count] = await Promise.all([
      (this.prisma as any).publicationReview.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * 20, take: 20, select: { id: true, rating: true, title: true, body: true, authorResponse: true, authorRespondedAt: true, createdAt: true } }),
      (this.prisma as any).publicationReview.aggregate({ where, _avg: { rating: true } }),
      (this.prisma as any).publicationReview.count({ where }),
    ]);
    return { items, page, pageSize: 20, total: count, averageRating: aggregate._avg.rating ? Number(Number(aggregate._avg.rating).toFixed(2)) : null };
  }

  async submitReview(userId: string, publicationId: string, dto: { entitlementId: string; rating: number; title?: string; body: string }) {
    if (!Number.isInteger(dto.rating) || dto.rating < 1 || dto.rating > 5) throw new BadRequestException('Rating must be an integer from 1 to 5.');
    const body = clean(dto.body); const title = dto.title ? clean(dto.title) : null;
    if (body.length < 20 || body.length > 4000) throw new BadRequestException('Review text must contain 20–4000 characters.');
    if (title && title.length > 120) throw new BadRequestException('Review title is too long.');
    const entitlement = await this.prisma.entitlement.findFirst({ where: { id: dto.entitlementId, userId, publicationId, status: 'ACTIVE', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, include: { publication: true } });
    if (!entitlement || !['PURCHASE', 'TRANSFER'].includes(entitlement.sourceType)) throw new ForbiddenException('A current purchased or transferred entitlement is required for a verified review.');
    if (entitlement.publication.creatorId === userId) throw new ForbiddenException('Authors cannot review their own book.');
    if (entitlement.publication.status !== 'PUBLISHED') throw new ForbiddenException('Only published books can be reviewed.');
    try {
      const review = await (this.prisma as any).publicationReview.create({ data: { publicationId, reviewerUserId: userId, entitlementId: dto.entitlementId, rating: dto.rating, title, body } });
      const publication = await this.prisma.publication.findUnique({ where: { id: publicationId }, select: { creatorId: true, title: true } });
      if (publication && publication.creatorId !== userId) await this.notifications.enqueue(publication.creatorId, { type: 'REVIEW_RECEIVED', title: 'New verified review', message: `A reader reviewed “${publication.title}”.`, href: `/author/publications/${publicationId}`, metadata: { publicationId, reviewId: review.id } });
      return review;
    } catch (error) {
      if ((error as any)?.code === 'P2002') throw new ConflictException('You have already reviewed this publication.');
      throw error;
    }
  }

  async respond(userId: string, reviewId: string, response: string) {
    const text = clean(response); if (text.length < 5 || text.length > 2000) throw new BadRequestException('Author response must contain 5–2000 characters.');
    const review = await (this.prisma as any).publicationReview.findUnique({ where: { id: reviewId }, include: { } });
    if (!review) throw new NotFoundException('Review not found.');
    const publication = await this.prisma.publication.findUnique({ where: { id: review.publicationId } });
    if (!publication || publication.creatorId !== userId) throw new ForbiddenException('Only the publication author can respond.');
    const updated = await (this.prisma as any).publicationReview.update({ where: { id: reviewId }, data: { authorResponse: text, authorRespondedAt: new Date() } });
    await this.notifications.enqueue(review.reviewerUserId, { type: 'AUTHOR_RESPONSE', title: 'The author responded to your review', message: 'An author has responded to a review you wrote.', href: `/catalogue/${publication.slug ?? review.publicationId}`, metadata: { publicationId: review.publicationId, reviewId } });
    return updated;
  }

  async reportReview(userId: string, reviewId: string, reason: string, details?: string) {
    const review = await (this.prisma as any).publicationReview.findUnique({ where: { id: reviewId } });
    if (!review || review.status !== 'PUBLISHED') throw new NotFoundException('Review not found.');
    if (review.reviewerUserId === userId) throw new ForbiddenException('You cannot report your own review.');
    return this.createReport('reviewReport', { reviewId, reporterUserId: userId, reason: clean(reason).slice(0, 60), details: details ? clean(details).slice(0, 1000) : null });
  }

  async reportUser(userId: string, targetUserId: string, reason: string, details?: string) {
    if (targetUserId === userId) throw new ForbiddenException('You cannot report yourself.');
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true } });
    if (!target) throw new NotFoundException('User not found.');
    return this.createReport('userReport', { targetUserId, reporterUserId: userId, reason: clean(reason).slice(0, 60), details: details ? clean(details).slice(0, 1000) : null });
  }

  private async createReport(model: 'reviewReport' | 'userReport', data: any) {
    if (data.reason.length < 3) throw new BadRequestException('A report reason is required.');
    try { return await (this.prisma as any)[model].create({ data }); }
    catch (error) { if ((error as any)?.code === 'P2002') throw new ConflictException('You have already reported this item.'); throw error; }
  }

  async moderationQueue() {
    const [reviews, users] = await Promise.all([
      (this.prisma as any).reviewReport.findMany({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } }, orderBy: { createdAt: 'asc' }, take: 100, include: { review: { select: { rating: true, title: true, body: true, publication: { select: { title: true } } } } } }),
      (this.prisma as any).userReport.findMany({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } }, orderBy: { createdAt: 'asc' }, take: 100, include: { target: { select: { email: true } } } }),
    ]);
    return { reviewReports: reviews, userReports: users };
  }

  async moderateReview(moderatorId: string, reviewId: string, action: 'HIDE' | 'REMOVE' | 'RESTORE', reason: string) {
    const note = clean(reason); if (note.length < 5) throw new BadRequestException('A moderation reason of at least 5 characters is required.');
    const status = action === 'HIDE' ? 'HIDDEN' : action === 'REMOVE' ? 'REMOVED' : 'PUBLISHED';
    return this.prisma.$transaction(async (tx) => {
      const review = await (tx as any).publicationReview.findUnique({ where: { id: reviewId } });
      if (!review) throw new NotFoundException('Review not found.');
      const updated = await (tx as any).publicationReview.update({ where: { id: reviewId }, data: { status } });
      await (tx as any).moderationAction.create({ data: { moderatorUserId: moderatorId, targetType: 'REVIEW', targetId: reviewId, action, reason: note, metadata: { previousStatus: review.status, newStatus: status } } });
      await (tx as any).reviewReport.updateMany({ where: { reviewId, status: { in: ['OPEN', 'UNDER_REVIEW'] } }, data: { status: 'ACTIONED', moderatorUserId: moderatorId, resolutionNote: note, resolvedAt: new Date() } });
      await (tx as any).notification.create({ data: { userId: review.reviewerUserId, type: 'REVIEW_MODERATED', title: 'Review moderation update', message: `Your review was ${status.toLowerCase()} by the moderation team.`, href: `/catalogue`, metadata: { reviewId, status }, emailStatus: 'PENDING', emailNextAttemptAt: new Date() } });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async resolveUserReport(moderatorId: string, reportId: string, status: 'DISMISSED' | 'ACTIONED', reason: string) {
    const note = clean(reason); if (note.length < 5) throw new BadRequestException('A resolution note of at least 5 characters is required.');
    return this.prisma.$transaction(async (tx) => {
      const report = await (tx as any).userReport.findUnique({ where: { id: reportId } });
      if (!report) throw new NotFoundException('User report not found.');
      const updated = await (tx as any).userReport.update({ where: { id: reportId }, data: { status, moderatorUserId: moderatorId, resolutionNote: note, resolvedAt: new Date() } });
      await (tx as any).moderationAction.create({ data: { moderatorUserId: moderatorId, targetType: 'USER_REPORT', targetId: reportId, action: status, reason: note, metadata: { targetUserId: report.targetUserId } } });
      await (tx as any).notification.create({ data: { userId: report.reporterUserId, type: 'REPORT_RESOLVED', title: 'Your report was reviewed', message: `Your report was ${status.toLowerCase()} by the moderation team.`, href: '/account', metadata: { reportId, status }, emailStatus: 'PENDING', emailNextAttemptAt: new Date() } });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
