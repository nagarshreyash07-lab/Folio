import { ConflictException, Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { EmailDeliveryService } from '../notifications/email-delivery.service';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const VERIFY_TTL_MS = 1000 * 60 * 60 * 24;
const PASSWORD_HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
// A process-local dummy hash makes unknown-account login attempts perform one Argon2 verification too.
const DUMMY_PASSWORD_HASH = argon2.hash(randomBytes(32).toString('base64url'), PASSWORD_HASH_OPTIONS);
const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly email: EmailDeliveryService) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) throw new ConflictException('An account with this email already exists.');
    const passwordHash = await argon2.hash(dto.password, PASSWORD_HASH_OPTIONS);
    const rawToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + VERIFY_TTL_MS);
    let user;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({ data: { email, passwordHash, termsAcceptedAt: new Date(), profile: { create: { displayName: dto.displayName.trim() } } }, select: { id: true, email: true, status: true, createdAt: true } });
        const readerRole = await tx.role.upsert({
          where: { name: 'READER' },
          create: { name: 'READER', description: 'Default role for reading and managing a personal library.' },
          update: {},
          select: { id: true },
        });
        await tx.userRole.create({ data: { userId: created.id, roleId: readerRole.id } });
        await tx.authToken.create({ data: { userId: created.id, tokenHash: hashToken(rawToken), type: 'EMAIL_VERIFICATION', expiresAt } });
        return created;
      });
    } catch (error) {
      // The pre-check improves the common response path; the unique constraint
      // remains authoritative when two registrations race.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
    await this.email.sendVerification(user.email, rawToken);
    return { message: 'Account created. Verify your email before signing in.', user };
  }

  async resendVerification(emailAddress: string) {
    const email = emailAddress.trim().toLowerCase();
    const genericResponse = { message: 'If verification is available for that account, a new email will be sent.' };
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, status: true, emailVerifiedAt: true },
    });
    if (!user || user.status !== 'PENDING_VERIFICATION' || user.emailVerifiedAt) return genericResponse;

    const rawToken = randomBytes(32).toString('base64url');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.authToken.updateMany({
        where: { userId: user.id, type: 'EMAIL_VERIFICATION', consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.authToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawToken),
          type: 'EMAIL_VERIFICATION',
          expiresAt: new Date(now.getTime() + VERIFY_TTL_MS),
        },
      });
    });

    void this.email.sendVerification(user.email, rawToken);
    return genericResponse;
  }

  async verifyEmail(rawToken: string) {
    const tokenHash = hashToken(rawToken);
    const token = await this.prisma.authToken.findUnique({ where: { tokenHash } });
    if (!token || token.type !== 'EMAIL_VERIFICATION' || token.consumedAt || token.expiresAt <= new Date()) throw new BadRequestException('The verification link is invalid or expired.');
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authToken.updateMany({ where: { id: token.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } });
      if (consumed.count !== 1) throw new BadRequestException('The verification link is invalid or expired.');
      const activated = await tx.user.updateMany({ where: { id: token.userId, status: 'PENDING_VERIFICATION', emailVerifiedAt: null }, data: { status: 'ACTIVE', emailVerifiedAt: new Date() } });
      if (activated.count !== 1) throw new BadRequestException('This account cannot be activated with the supplied link.');
    });
    return { message: 'Email verified. You can now sign in.' };
  }

  async requestPasswordReset(emailAddress: string) {
    const email = emailAddress.trim().toLowerCase();
    const genericResponse = { message: 'If an eligible account exists for that email, password reset instructions will be sent.' };
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, email: true, status: true, emailVerifiedAt: true } });
    if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt) return genericResponse;

    const rawToken = randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);
    await this.prisma.$transaction(async (tx) => {
      // Only the newest outstanding reset link remains usable.
      await tx.authToken.updateMany({
        where: { userId: user.id, type: 'PASSWORD_RESET', consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.authToken.create({
        data: { userId: user.id, tokenHash: hashToken(rawToken), type: 'PASSWORD_RESET', expiresAt },
      });
    });

    // Keep the public response identical for known and unknown addresses.
    void this.email.sendPasswordReset(user.email, rawToken);
    return genericResponse;
  }

  async resetPassword(rawToken: string, newPassword: string) {
    const tokenHash = hashToken(rawToken);
    const token = await this.prisma.authToken.findUnique({ where: { tokenHash } });
    const now = new Date();
    if (!token || token.type !== 'PASSWORD_RESET' || token.consumedAt || token.expiresAt <= now) {
      throw new BadRequestException('The password reset link is invalid or expired.');
    }

    // Argon2 is intentionally run before opening the transaction to avoid holding
    // database locks while performing an expensive password hash.
    const passwordHash = await argon2.hash(newPassword, PASSWORD_HASH_OPTIONS);

    await this.prisma.$transaction(async (tx) => {
      const consumedAt = new Date();
      const consumed = await tx.authToken.updateMany({
        where: { id: token.id, userId: token.userId, type: 'PASSWORD_RESET', consumedAt: null, expiresAt: { gt: consumedAt } },
        data: { consumedAt },
      });
      if (consumed.count !== 1) throw new BadRequestException('The password reset link is invalid or expired.');

      const updated = await tx.user.updateMany({
        where: { id: token.userId, status: 'ACTIVE', emailVerifiedAt: { not: null } },
        data: { passwordHash },
      });
      if (updated.count !== 1) throw new BadRequestException('This account cannot reset its password.');

      // A password change invalidates every existing login session and all other reset links.
      await tx.userSession.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: consumedAt },
      });
      await tx.authToken.updateMany({
        where: { userId: token.userId, type: 'PASSWORD_RESET', consumedAt: null },
        data: { consumedAt },
      });
    });

    return { message: 'Password updated. Sign in again using your new password.' };
  }

  async login(dto: LoginDto, metadata: { userAgent?: string; ip?: string } = {}) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email }, include: { userRoles: { include: { role: true } } } });
    const hashToVerify = user?.passwordHash ?? await DUMMY_PASSWORD_HASH;
    let passwordMatches = false;
    try {
      passwordMatches = await argon2.verify(hashToVerify, dto.password);
    } catch {
      // A malformed stored hash must fail closed with the same public response.
      passwordMatches = false;
    }
    if (!user || !passwordMatches || user.status !== 'ACTIVE' || !user.emailVerifiedAt) {
      throw new UnauthorizedException('Invalid email or password, or account is not eligible to sign in.');
    }
    const rawToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const ipHash = metadata.ip ? hashToken(metadata.ip) : undefined;
    const session = await this.prisma.userSession.create({ data: { userId: user.id, tokenHash: hashToken(rawToken), expiresAt, userAgent: metadata.userAgent?.slice(0, 512), ipHash } });
    return { token: rawToken, expiresAt, user: { id: user.id, email: user.email, roles: user.userRoles.map((r) => r.role.name) }, sessionId: session.id };
  }

  async authenticate(rawToken?: string) {
    if (!rawToken) throw new UnauthorizedException();
    const session = await this.prisma.userSession.findUnique({ where: { tokenHash: hashToken(rawToken) }, include: { user: { include: { userRoles: { include: { role: true } } } } } });
    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now || session.user.status !== 'ACTIVE') throw new UnauthorizedException();
    // Update activity at most once every five minutes to avoid a write on every API request.
    const activityCutoff = new Date(now.getTime() - 5 * 60 * 1000);
    if (session.lastSeenAt < activityCutoff) {
      await this.prisma.userSession.updateMany({
        where: { id: session.id, revokedAt: null, lastSeenAt: { lt: activityCutoff } },
        data: { lastSeenAt: now },
      });
    }
    return { id: session.user.id, email: session.user.email, roles: session.user.userRoles.map((r) => r.role.name), sessionId: session.id };
  }

  async logout(sessionId?: string) {
    if (sessionId) await this.prisma.userSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
    return { message: 'Signed out.' };
  }

  async listSessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true, userAgent: true },
      orderBy: { lastSeenAt: 'desc' },
    });
    return sessions.map((session) => ({ ...session, isCurrent: session.id === currentSessionId }));
  }

  async revokeSession(userId: string, sessionId: string) {
    const result = await this.prisma.userSession.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (result.count !== 1) throw new BadRequestException('Session was not found or is already revoked.');
    return { message: 'Session revoked.' };
  }

  async revokeOtherSessions(userId: string, currentSessionId: string) {
    const result = await this.prisma.userSession.updateMany({ where: { userId, id: { not: currentSessionId }, revokedAt: null, expiresAt: { gt: new Date() } }, data: { revokedAt: new Date() } });
    return { message: 'Other sessions revoked.', revokedCount: result.count };
  }
}
