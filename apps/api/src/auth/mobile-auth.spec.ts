import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuthService } from './auth.service';
import { SessionGuard } from './session.guard';
import { AuthController } from './auth.controller';
import * as argon2 from 'argon2';
jest.mock('argon2', () => ({ argon2id: 2, hash: jest.fn().mockResolvedValue('hash'), verify: jest.fn() }));

describe('mobile sessions', () => {
  const user = { id: 'u1', email: 'a@example.com', status: 'ACTIVE', emailVerifiedAt: new Date(), userRoles: [] };
  let prisma: any; let auth: AuthService;
  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn().mockResolvedValue(user) }, userSession: { create: jest.fn().mockResolvedValue({ id: 's1' }), findUnique: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }), findMany: jest.fn() } };
    auth = new AuthService(prisma, {} as any);
    (argon2.verify as jest.Mock).mockResolvedValue(true);
  });
  it('returns a token without setting a cookie and labels the session', async () => {
    const controller = new AuthController(auth);
    const result = await controller.mobileLogin({ email: user.email, password: 'password' }, { ip: '127.0.0.1' } as any);
    expect(result.token).toBeTruthy(); expect(result).not.toHaveProperty('sessionId');
    expect(prisma.userSession.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userAgent: 'FOLIO Android', tokenHash: createHash('sha256').update(result.token).digest('hex') }) });
  });
  it('accepts bearer and rejects malformed bearer even with a cookie', async () => {
    const authenticate = jest.spyOn(auth, 'authenticate').mockResolvedValue({ ...user, roles: [], sessionId: 's1' });
    const guard = new SessionGuard(auth);
    const req: any = { headers: { authorization: 'Bearer abc_123' }, cookies: { folio_session: 'cookie' } };
    const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as any;
    await guard.canActivate(ctx); expect(authenticate).toHaveBeenCalledWith('abc_123');
    req.headers.authorization = 'Bearer bad token'; await guard.canActivate(ctx); expect(authenticate).toHaveBeenLastCalledWith(undefined);
  });
  it.each(['revoked', 'expired'])('refuses %s tokens', async (kind) => {
    prisma.userSession.findUnique.mockResolvedValue({ id: 's1', user, revokedAt: kind === 'revoked' ? new Date() : null, expiresAt: new Date(Date.now() + (kind === 'expired' ? -1000 : 60000)), lastSeenAt: new Date() });
    await expect(auth.authenticate('abc')).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('scopes session revocation to the authenticated user', async () => {
    await auth.revokeSession('u1', 'other-session');
    expect(prisma.userSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 'other-session', userId: 'u1' }) }));
    await auth.revokeOtherSessions('u1', 's1');
    expect(prisma.userSession.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: 'u1', id: { not: 's1' } }) }));
  });
});
