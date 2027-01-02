import { BadRequestException, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { memoryStorage } from 'multer';
import { SessionGuard } from '../auth/session.guard';
import { PrismaService } from '../database/prisma.service';
import { ClamAvScannerService } from '../manuscripts/clamav-scanner.service';
import { UserRateLimit } from '../security/user-rate-limit.guard';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';

export const MAX_AVATAR_BYTES = 200 * 1024;
/** Small JPEG without EXIF, which can carry the photographer's location. The website re-encodes before upload. */
export const isSafeAvatar = (b: Buffer) => b.length > 3 && b.length <= MAX_AVATAR_BYTES && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && !b.includes('Exif\0\0');

@Controller()
@UseGuards(SessionGuard)
export class AvatarController {
  constructor(private readonly prisma: PrismaService, private readonly storage: PrivateObjectStorageService, private readonly scanner: ClamAvScannerService) {}

  @Post('profile/me/avatar') @UseGuards(UserRateLimit('avatar', 10, 3600))
  @UseInterceptors(FileInterceptor('avatar', { storage: memoryStorage(), limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0, parts: 1 } }))
  async upload(@Req() req: Request, @UploadedFile() file?: Express.Multer.File) {
    if (!file || !isSafeAvatar(file.buffer)) throw new BadRequestException('Choose a JPEG photo up to 200 KB.');
    const sha = createHash('sha256').update(file.buffer).digest('hex');
    const temp = `quarantine/${randomUUID()}.avatar`;
    const key = `avatars/${randomUUID()}.jpg`;
    await this.storage.putQuarantinedObject(temp, file.buffer, sha);
    try {
      if (await this.scanner.scan(file.buffer) !== 'CLEAN') throw new BadRequestException('The photo could not pass malware scanning.');
      await this.storage.promoteQuarantinedObject(temp, key, sha);
    } catch (error) { await this.storage.deleteObject(temp).catch(() => undefined); throw error; }
    await this.replace(req.user!.id, key);
    return { saved: true };
  }

  @Delete('profile/me/avatar')
  async remove(@Req() req: Request) { await this.replace(req.user!.id, null); return { removed: true }; }

  @Get('avatars/:userId')
  async show(@Param('userId', new ParseUUIDPipe()) userId: string, @Res() res: Response) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId }, select: { avatarKey: true } });
    if (!profile?.avatarKey) throw new NotFoundException('No photo.');
    const body = await this.storage.getProtectedObject(profile.avatarKey);
    // same-site: the website and API use different ports or subdomains.
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=60', 'Cross-Origin-Resource-Policy': 'same-site' }).send(body);
  }

  private async replace(userId: string, avatarKey: string | null) {
    const old = await this.prisma.userProfile.findUnique({ where: { userId }, select: { avatarKey: true } });
    if (!old) throw new NotFoundException('Profile not found.');
    await this.prisma.userProfile.update({ where: { userId }, data: { avatarKey } });
    if (old.avatarKey) await this.storage.deleteObject(old.avatarKey).catch(() => undefined);
  }
}
