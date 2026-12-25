import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        status: true,
        emailVerifiedAt: true,
        createdAt: true,
        profile: { select: { displayName: true, biography: true, avatarKey: true, updatedAt: true } },
        userRoles: { select: { role: { select: { name: true } } } },
      },
    });
    if (!user) throw new NotFoundException('Account not found.');
    const { userRoles, ...account } = user;
    return { ...account, roles: userRoles.map((assignment) => assignment.role.name) };
  }

  async updateMyProfile(userId: string, dto: UpdateProfileDto) {
    if (dto.displayName === undefined && dto.biography === undefined) {
      throw new BadRequestException('Provide at least one profile field to update.');
    }
    const current = await this.prisma.userProfile.findUnique({ where: { userId }, select: { displayName: true } });
    if (!current) throw new NotFoundException('Profile not found.');
    if (dto.displayName !== undefined && dto.displayName.trim().length < 2) {
      throw new BadRequestException('Display name must contain at least two non-space characters.');
    }

    return this.prisma.userProfile.update({
      where: { userId },
      data: {
        ...(dto.displayName !== undefined ? { displayName: dto.displayName.trim() } : {}),
        ...(dto.biography !== undefined ? { biography: dto.biography.trim() || null } : {}),
      },
      select: { displayName: true, biography: true, avatarKey: true, updatedAt: true },
    });
  }

  async becomeAuthor(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.upsert({
        where: { name: 'AUTHOR' },
        create: { name: 'AUTHOR', description: 'Self-service creator role for authoring and managing owned publications.' },
        update: {},
        select: { id: true, name: true },
      });
      await tx.userRole.upsert({
        where: { userId_roleId: { userId, roleId: role.id } },
        create: { userId, roleId: role.id },
        update: {},
      });
      return { message: 'Author workspace enabled.', role: role.name };
    });
  }

  async getAuthorDashboard(userId: string) {
    const [profile, draftCount, submittedCount, reviewCount, approvedCount, publishedCount, rejectedCount, totalCount, recentPublications] = await Promise.all([
      this.prisma.userProfile.findUnique({
        where: { userId },
        select: { displayName: true, biography: true, avatarKey: true },
      }),
      this.prisma.publication.count({ where: { creatorId: userId, status: 'DRAFT' } }),
      this.prisma.publication.count({ where: { creatorId: userId, status: 'SUBMITTED' } }),
      this.prisma.publication.count({ where: { creatorId: userId, status: 'UNDER_REVIEW' } }),
      this.prisma.publication.count({ where: { creatorId: userId, status: 'APPROVED' } }),
      this.prisma.publication.count({ where: { creatorId: userId, status: 'PUBLISHED' } }),
      this.prisma.publication.count({ where: { creatorId: userId, status: 'REJECTED' } }),
      this.prisma.publication.count({ where: { creatorId: userId } }),
      this.prisma.publication.findMany({
        where: { creatorId: userId },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        select: { id: true, title: true, status: true, language: true, createdAt: true, updatedAt: true },
      }),
    ]);
    return {
      profile,
      metrics: { draftCount, submittedCount, reviewCount, approvedCount, publishedCount, rejectedCount, totalCount },
      recentPublications,
    };
  }
}
