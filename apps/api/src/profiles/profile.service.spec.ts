import { BadRequestException } from '@nestjs/common';
import { ProfileService } from './profile.service';

describe('ProfileService', () => {
  let prisma: any;
  let service: ProfileService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      userProfile: { findUnique: jest.fn(), update: jest.fn() },
      publication: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(async (callback: (tx: any) => Promise<unknown>) => callback(prisma.tx)),
      tx: {
        role: { upsert: jest.fn().mockResolvedValue({ id: 'author-role', name: 'AUTHOR' }) },
        userRole: { upsert: jest.fn().mockResolvedValue({}) },
      },
    };
    service = new ProfileService(prisma);
  });

  it('returns account information without credential or raw role-assignment fields', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1', email: 'reader@example.com', status: 'ACTIVE', emailVerifiedAt: new Date(), createdAt: new Date(),
      profile: { displayName: 'Reader', biography: null, avatarKey: null, updatedAt: new Date() },
      userRoles: [{ role: { name: 'READER' } }],
    });

    const result = await service.getMyProfile('user-1');

    expect(result.roles).toEqual(['READER']);
    expect(result).not.toHaveProperty('userRoles');
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('only self-assigns the AUTHOR role through the creator onboarding method', async () => {
    const result = await service.becomeAuthor('user-1');

    expect(prisma.tx.role.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { name: 'AUTHOR' },
      create: expect.objectContaining({ name: 'AUTHOR' }),
    }));
    expect(prisma.tx.userRole.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_roleId: { userId: 'user-1', roleId: 'author-role' } },
    }));
    expect(result.role).toBe('AUTHOR');
  });

  it('rejects profile updates that do not contain an editable field', async () => {
    await expect(service.updateMyProfile('user-1', {})).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userProfile.update).not.toHaveBeenCalled();
  });

  it('scopes the author dashboard query to the authenticated user', async () => {
    await service.getAuthorDashboard('user-1');

    expect(prisma.publication.count).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ creatorId: 'user-1' }) }));
    expect(prisma.publication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { creatorId: 'user-1' },
      take: 10,
    }));
  });
});
