import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { RedisService } from '../cache/redis.service';

const SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;

@Injectable()
export class ReaderRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.user?.id;
    if (!userId) return false;
    const sessionId = typeof request.params?.sessionId === 'string' ? request.params.sessionId : 'reader-session';
    const identity = createHash('sha256').update(`${userId}:${sessionId}`).digest('hex').slice(0, 32);
    const windowMs = 60_000;
    const result = await this.redis.eval(SCRIPT, [`folio:ratelimit:reader:${identity}`], [String(windowMs)]) as [number | string, number | string];
    const count = Number(result[0]);
    const ttl = Math.max(1, Number(result[1]));
    if (count > 120) throw new HttpException({ message: 'Reading speed limit reached. Please slow down.', retryAfterSeconds: Math.ceil(ttl / 1000) }, HttpStatus.TOO_MANY_REQUESTS);
    return true;
  }
}
