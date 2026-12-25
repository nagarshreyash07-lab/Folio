import { BadRequestException } from '@nestjs/common';
import { AuthService } from './auth.service';
import * as argon2 from 'argon2';

jest.mock('argon2', () => ({
  argon2id: 2,
  hash: jest.fn().mockResolvedValue('argon2-new-password-hash'),
  verify: jest.fn(),
}));

describe('AuthService password recovery', () => {
  const eligibleUser = {
    id: 'user-1',
    email: 'reader@example.com',
    status: 'ACTIVE',
    emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  let prisma: any;
  let email: any;
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = {
      user: { findUnique: jest.fn() },
      authToken: { findUnique: jest.fn() },
      userSession: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      $transaction: jest.fn(async (callback: (tx: any) => Promise<unknown>) => callback(prisma.tx)),
      tx: {
        authToken: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          create: jest.fn().mockResolvedValue({ id: 'reset-token-1' }),
        },
        user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        userSession: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      },
    };
    email = {
      sendVerification: jest.fn().mockResolvedValue(true),
      sendPasswordReset: jest.fn().mockResolvedValue(true),
    };
    service = new AuthService(prisma, email);
  });

  it('returns the same public response when the email does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await service.requestPasswordReset('unknown@example.com');

    expect(result.message).toContain('If an eligible account exists');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(email.sendPasswordReset).not.toHaveBeenCalled();
  });

  it('creates a short-lived hashed reset token for an eligible account', async () => {
    prisma.user.findUnique.mockResolvedValue(eligibleUser);

    const result = await service.requestPasswordReset(' READER@example.com ');

    expect(result.message).toContain('If an eligible account exists');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'reader@example.com' },
      select: { id: true, email: true, status: true, emailVerifiedAt: true },
    });
    expect(prisma.tx.authToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        type: 'PASSWORD_RESET',
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
      }),
    });
    expect(email.sendPasswordReset).toHaveBeenCalledWith('reader@example.com', expect.any(String));
  });

  it('changes the password and revokes all sessions atomically', async () => {
    prisma.authToken.findUnique.mockResolvedValue({
      id: 'token-1',
      userId: 'user-1',
      type: 'PASSWORD_RESET',
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });

    const result = await service.resetPassword('a'.repeat(43), 'a-strong-new-password');

    expect(argon2.hash).toHaveBeenCalledWith('a-strong-new-password', expect.objectContaining({ type: 2 }));
    expect(prisma.tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', status: 'ACTIVE', emailVerifiedAt: { not: null } },
      data: { passwordHash: 'argon2-new-password-hash' },
    });
    expect(prisma.tx.userSession.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(result.message).toContain('Sign in again');
  });

  it('performs an Argon2 verification for an unknown account before returning the generic login error', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    (argon2.verify as jest.Mock).mockResolvedValue(false);

    await expect(service.login({ email: 'unknown@example.com', password: 'incorrect-password' }))
      .rejects.toThrow('Invalid email or password, or account is not eligible to sign in.');
    expect(argon2.verify).toHaveBeenCalledWith(expect.any(String), 'incorrect-password');
  });

  it('rejects a consumed or expired reset token', async () => {
    prisma.authToken.findUnique.mockResolvedValue({
      id: 'token-1', userId: 'user-1', type: 'PASSWORD_RESET',
      consumedAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(service.resetPassword('a'.repeat(43), 'a-strong-new-password')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
