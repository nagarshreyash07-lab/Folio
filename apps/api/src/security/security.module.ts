import { Module } from '@nestjs/common';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';

@Module({ providers: [AuthRateLimitGuard], exports: [AuthRateLimitGuard] })
export class SecurityModule {}
