import { UserRateLimit } from '../security/user-rate-limit.guard';
import { Body, ConflictException, Controller, Delete, ForbiddenException, Get, Module, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module';
import { SessionGuard } from '../auth/session.guard';
import { PrismaService } from '../database/prisma.service';

class ConnectDto { @IsUUID() userId!: string; }
class MessageDto { @IsString() @MinLength(1) @MaxLength(2000) body!: string; }

@Controller('me/connections')
@UseGuards(SessionGuard)
class SocialController {
  constructor(private readonly prisma: PrismaService) {}
  private get db() { return this.prisma as any; }

  @Get('people') @UseGuards(UserRateLimit('people', 60, 60)) async people(@Req() req: Request, @Query('q') q = '') {
    if (typeof q !== 'string' || q.trim().length < 2) return [];
    const hidden = await this.blockedWith(req.user!.id);
    return this.db.userProfile.findMany({ where: { userId: { notIn: [req.user!.id, ...hidden] }, user: { status: 'ACTIVE' }, displayName: { contains: q.trim(), mode: 'insensitive' } }, select: { userId: true, displayName: true, biography: true }, take: 20 });
  }

  @Get() async list(@Req() req: Request) {
    const me = req.user!.id;
    const rows = await this.db.connection.findMany({ where: { OR: [{ requesterId: me }, { addresseeId: me }] } });
    const other = (c: any) => (c.requesterId === me ? c.addresseeId : c.requesterId);
    const profiles = await this.db.userProfile.findMany({ where: { userId: { in: rows.map(other) } } });
    const unread = await Promise.all(rows.map((c: any) => {
      const readAt = c.requesterId === me ? c.requesterReadAt : c.addresseeReadAt;
      return this.db.directMessage.count({ where: { connectionId: c.id, senderId: { not: me }, ...(readAt ? { createdAt: { gt: readAt } } : {}) } });
    }));
    return rows.map((c: any, index: number) => {
      const p = profiles.find((x: any) => x.userId === other(c));
      return { id: c.id, userId: other(c), name: p?.displayName ?? 'Reader', bio: p?.biography ?? '', accepted: c.accepted, incoming: !c.accepted && c.addresseeId === me, unread: unread[index] };
    });
  }

  @Post() @UseGuards(UserRateLimit('connect', 20, 3600)) async request(@Req() req: Request, @Body() dto: ConnectDto) {
    const me = req.user!.id;
    if (dto.userId === me || !await this.db.user.findFirst({ where: { id: dto.userId, status: 'ACTIVE' } }) || (await this.blockedWith(me)).includes(dto.userId)) throw new ForbiddenException('You cannot connect with that account.');
    const pairKey = [me, dto.userId].sort().join(':');
    if (await this.db.connection.findUnique({ where: { pairKey } })) throw new ConflictException('A request or connection already exists.');
    await this.db.connection.create({ data: { requesterId: me, addresseeId: dto.userId, pairKey } });
    await this.db.notification.create({ data: { userId: dto.userId, type: 'SYSTEM', title: 'New connection request', message: 'Someone would like to connect with you.', href: '/messages' } });
    return { ok: true };
  }

  @Post(':id/accept') async accept(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) {
    const r = await this.db.connection.updateMany({ where: { id, addresseeId: req.user!.id }, data: { accepted: true } });
    if (!r.count) throw new ForbiddenException('Request not found.');
    return { ok: true };
  }

  @Delete(':id') async remove(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) {
    const me = req.user!.id;
    await this.db.connection.deleteMany({ where: { id, OR: [{ requesterId: me }, { addresseeId: me }] } });
    return { ok: true };
  }

  @Post(':id/block') async block(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) {
    const me = req.user!.id;
    const link = await this.db.connection.findFirst({ where: { id, OR: [{ requesterId: me }, { addresseeId: me }] } });
    if (!link) throw new ForbiddenException('Connection not found.');
    const blockedId: string = link.requesterId === me ? link.addresseeId : link.requesterId;
    await this.db.userBlock.upsert({ where: { blockerId_blockedId: { blockerId: me, blockedId } }, create: { blockerId: me, blockedId }, update: {} });
    await this.db.connection.delete({ where: { id } });
    return { ok: true };
  }

  /** Everyone this user blocked, or was blocked by. */
  private async blockedWith(me: string): Promise<string[]> {
    const rows = await this.db.userBlock.findMany({ where: { OR: [{ blockerId: me }, { blockedId: me }] } });
    return rows.map((r: { blockerId: string; blockedId: string }) => (r.blockerId === me ? r.blockedId : r.blockerId));
  }

  @Get('blocked') async blocked(@Req() req: Request) {
    const rows = await this.db.userBlock.findMany({ where: { blockerId: req.user!.id }, orderBy: { createdAt: 'desc' } });
    const profiles = await this.db.userProfile.findMany({ where: { userId: { in: rows.map((r: any) => r.blockedId) } } });
    return rows.map((r: any) => ({ userId: r.blockedId, name: profiles.find((p: any) => p.userId === r.blockedId)?.displayName ?? 'Reader' }));
  }

  @Delete('blocked/:userId') async unblock(@Req() req: Request, @Param('userId', new ParseUUIDPipe()) userId: string) {
    await this.db.userBlock.deleteMany({ where: { blockerId: req.user!.id, blockedId: userId } });
    return { ok: true };
  }

  private async member(id: string, me: string) {
    if (!await this.db.connection.findFirst({ where: { id, accepted: true, OR: [{ requesterId: me }, { addresseeId: me }] } })) throw new ForbiddenException('You are not connected.');
  }

  @Get(':id/messages') async messages(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.member(id, req.user!.id);
    const rows = await this.db.directMessage.findMany({ where: { connectionId: id }, orderBy: { createdAt: 'desc' }, take: 100 });
    const me = req.user!.id;
    const now = new Date();
    // Only the caller's own read marker moves.
    await this.db.connection.updateMany({ where: { id, requesterId: me }, data: { requesterReadAt: now } });
    await this.db.connection.updateMany({ where: { id, addresseeId: me }, data: { addresseeReadAt: now } });
    return rows.reverse().map((m: any) => ({ id: m.id, body: m.body, mine: m.senderId === req.user!.id }));
  }

  @Post(':id/messages') @UseGuards(UserRateLimit('chat', 30, 60)) async send(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: MessageDto) {
    await this.member(id, req.user!.id);
    await this.db.directMessage.create({ data: { connectionId: id, senderId: req.user!.id, body: dto.body } });
    return { ok: true };
  }
}

@Module({ imports: [AuthModule], controllers: [SocialController] })
export class SocialModule {}
