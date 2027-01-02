import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SecurityModule } from '../security/security.module';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { OfflineController } from './offline.controller';
import { OfflineService } from './offline.service';

@Module({ imports: [AuthModule, SecurityModule], controllers: [OfflineController], providers: [OfflineService, PrivateObjectStorageService] })
export class OfflineModule {}
