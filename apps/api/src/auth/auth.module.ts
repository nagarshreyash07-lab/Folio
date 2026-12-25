import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionGuard } from './session.guard';
import { RolesGuard } from './roles.guard';
import { EmailDeliveryService } from '../notifications/email-delivery.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, SessionGuard, RolesGuard, EmailDeliveryService],
  exports: [AuthService, SessionGuard, RolesGuard],
})
export class AuthModule {}
