import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, Type, mixin } from '@nestjs/common';
import type { Request } from 'express';
import { RedisService } from '../cache/redis.service';

const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return n
`;

/**
 * Fixed window per signed-in user and action name, so changing an ID or code in the URL does not reset it.
 * Use after SessionGuard. Fails closed if Redis is down.
 */
export function UserRateLimit(name: string, limit: number, windowSeconds: number): Type<CanActivate> {
  @Injectable()
  class Guard implements CanActivate {
    constructor(private readonly redis: RedisService) {}
    async canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest<Request>();
      const who = request.user?.id ?? request.ip ?? 'unknown';
      const count = Number(await this.redis.eval(SCRIPT, [`folio:ratelimit:${name}:${who}`], [String(windowSeconds * 1000)]));
      if (count > limit) throw new HttpException('Too many requests. Please wait a little and try again.', HttpStatus.TOO_MANY_REQUESTS);
      return true;
    }
  }
  return mixin(Guard);
}
