import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './cache/redis.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}

  @Get('live')
  live() {
    return { status: 'ok', service: 'folio-api', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  async ready() {
    const checks = await Promise.allSettled([
      this.prisma.$queryRaw`SELECT 1`,
      this.redis.ping(),
    ]);
    const dependencies = { database: checks[0].status === 'fulfilled', redis: checks[1].status === 'fulfilled' };
    if (!dependencies.database || !dependencies.redis) {
      throw new ServiceUnavailableException({ status: 'not_ready', dependencies });
    }
    return { status: 'ready', dependencies, timestamp: new Date().toISOString() };
  }
}
