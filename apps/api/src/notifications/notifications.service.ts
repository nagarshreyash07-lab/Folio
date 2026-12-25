import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async enqueue(userId: string, input: { type: string; title: string; message: string; href?: string; metadata?: Record<string, unknown>; email?: boolean }) {
    const preference = await (this.prisma as any).notificationPreference.findUnique({ where: { userId } });
    const emailEnabled = input.email !== false && preference?.emailEnabled !== false;
    return (this.prisma as any).notification.create({ data: {
      userId, type: input.type, title: input.title.slice(0, 160), message: input.message.slice(0, 1000),
      href: input.href?.slice(0, 500), metadata: input.metadata,
      emailStatus: emailEnabled ? 'PENDING' : 'NOT_REQUESTED', emailNextAttemptAt: emailEnabled ? new Date() : null,
    } });
  }

  async inbox(userId: string, page = 1) {
    const skip = (Math.max(1, Math.min(500, page)) - 1) * 30;
    const where = { userId };
    const [items, unreadCount, total] = await Promise.all([
      (this.prisma as any).notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: 30, select: { id: true, type: true, title: true, message: true, href: true, readAt: true, createdAt: true } }),
      (this.prisma as any).notification.count({ where: { userId, readAt: null } }),
      (this.prisma as any).notification.count({ where }),
    ]);
    return { items, unreadCount, total, page: Math.max(1, page), pageSize: 30 };
  }

  async markRead(userId: string, id: string) {
    const result = await (this.prisma as any).notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    if (!result.count) {
      const exists = await (this.prisma as any).notification.findFirst({ where: { id, userId }, select: { id: true } });
      if (!exists) throw new NotFoundException('Notification not found.');
    }
    return { success: true, alreadyRead: result.count === 0 };
  }

  async markAllRead(userId: string) {
    const result = await (this.prisma as any).notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: result.count };
  }

  async preferences(userId: string) {
    return (this.prisma as any).notificationPreference.upsert({ where: { userId }, create: { userId }, update: {}, select: { emailEnabled: true, updatedAt: true } });
  }

  async updatePreferences(userId: string, emailEnabled: boolean) {
    if (typeof emailEnabled !== 'boolean') throw new BadRequestException('emailEnabled must be a boolean.');
    return (this.prisma as any).notificationPreference.upsert({ where: { userId }, create: { userId, emailEnabled }, update: { emailEnabled }, select: { emailEnabled: true, updatedAt: true } });
  }
}
