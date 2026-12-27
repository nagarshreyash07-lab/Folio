import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { RedisService } from '../cache/redis.service';

// Atomic fixed-window limiter. Redis is shared across API instances; requests fail closed if Redis is unavailable.
const SCRIPT = `
local ipCount = redis.call('INCR', KEYS[1])
if ipCount == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local accountCount = redis.call('INCR', KEYS[2])
if accountCount == 1 then redis.call('PEXPIRE', KEYS[2], ARGV[1]) end
local ipTtl = redis.call('PTTL', KEYS[1])
local accountTtl = redis.call('PTTL', KEYS[2])
return { ipCount, accountCount, math.max(ipTtl, accountTtl) }
`;

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip || request.socket.remoteAddress || 'unknown';
    const identity = createHash('sha256').update(ip).digest('hex').slice(0, 32);
    // Share the login budget across browser and mobile endpoints.
    const route = request.path.replace(/\/auth\/mobile\/login$/, '/auth/login');
    // Add a privacy-preserving account dimension when an email is supplied. This
    // makes simple IP rotation less effective without placing email addresses in Redis keys.
    const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : '';
    const account = email ? createHash('sha256').update(email).digest('hex').slice(0, 32) : `ip-${identity}`;
    const keys = [
      `folio:ratelimit:auth:${route}:ip:${identity}`,
      `folio:ratelimit:auth:${route}:account:${account}`,
    ];
    const isVerification = route.endsWith('/verify-email');
    const limit = isVerification ? 8 : 10;
    const windowMs = 15 * 60 * 1000;
    const result = await this.redis.eval(SCRIPT, keys, [String(windowMs)]) as [number | string, number | string, number | string];
    const ipCount = Number(result[0]);
    const accountCount = Number(result[1]);
    const ttl = Math.max(1, Number(result[2]));
    if (ipCount > limit || accountCount > limit) {
      throw new HttpException({ message: 'Too many attempts. Try again later.', retryAfterSeconds: Math.ceil(ttl / 1000) }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
