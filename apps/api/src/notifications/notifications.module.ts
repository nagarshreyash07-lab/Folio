import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmailDeliveryService } from './email-delivery.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
@Module({ imports: [AuthModule], controllers: [NotificationsController], providers: [NotificationsService, EmailDeliveryService], exports: [NotificationsService, EmailDeliveryService] })
export class NotificationsModule {}
