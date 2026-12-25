import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ModerationController, MyReviewsController, PublicReviewsController, UserReportsController } from './community.controller';
import { CommunityService } from './community.service';
import { NotificationsModule } from '../notifications/notifications.module';
@Module({ imports: [AuthModule, NotificationsModule], controllers: [PublicReviewsController, MyReviewsController, UserReportsController, ModerationController], providers: [CommunityService], exports: [CommunityService] })
export class CommunityModule {}
