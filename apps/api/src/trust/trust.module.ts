import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SecurityModule } from '../security/security.module';
import { AdminTrustController, MyDisputesController } from './trust.controller';
import { TrustService } from './trust.service';

@Module({ imports: [AuthModule, SecurityModule], controllers: [MyDisputesController, AdminTrustController], providers: [TrustService] })
export class TrustModule {}
