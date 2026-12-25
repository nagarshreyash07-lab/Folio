import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { CacheModule } from './cache/cache.module';
import { SecurityModule } from './security/security.module';
import { ProfilesModule } from './profiles/profiles.module';
import { ManuscriptsModule } from './manuscripts/manuscripts.module';
import { LicenceModule } from './licences/licence.module';
import { PublicationsModule } from './publications/publications.module';
import { ReaderModule } from './reader/reader.module';
import { EntitlementsModule } from './entitlements/entitlements.module';
import { PaymentsModule } from './payments/payments.module';
import { TransfersModule } from './transfers/transfers.module';
import { CommunityModule } from './community/community.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AdminModule } from './admin/admin.module';

@Module({ imports: [DatabaseModule, CacheModule, SecurityModule, AuthModule, ProfilesModule, ManuscriptsModule, LicenceModule, PublicationsModule, ReaderModule, EntitlementsModule, PaymentsModule, TransfersModule, NotificationsModule, CommunityModule, AdminModule], controllers: [HealthController] })
export class AppModule {}
