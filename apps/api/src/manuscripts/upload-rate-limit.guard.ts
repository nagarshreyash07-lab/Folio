import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { RedisService } from '../cache/redis.service';

const SCRIPT = `
local userCount = redis.call('INCR', KEYS[1])
if userCount == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ipCount = redis.call('INCR', KEYS[2])
if ipCount == 1 then redis.call('PEXPIRE', KEYS[2], ARGV[1]) end
return { userCount, ipCount, math.max(redis.call('PTTL', KEYS[1]), redis.call('PTTL', KEYS[2])) }
`;

@Injectable()
export class UploadRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.user?.id;
    if (!userId) return false;
    const ip = request.ip || request.socket.remoteAddress || 'unknown';
    const ipHash = createHash('sha256').update(ip).digest('hex').slice(0, 32);
    const userHash = createHash('sha256').update(userId).digest('hex').slice(0, 32);
    const windowMs = 60 * 60 * 1000;
    const result = await this.redis.eval(SCRIPT, [
      `folio:ratelimit:manuscript:user:${userHash}`,
      `folio:ratelimit:manuscript:ip:${ipHash}`,
    ], [String(windowMs)]) as [number | string, number | string, number | string];
    const userCount = Number(result[0]);
    const ipCount = Number(result[1]);
    if (userCount > 5 || ipCount > 15) {
      throw new HttpException('Upload limit reached. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
