import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { ReaderAssetProcessorService } from './reader-asset-processor.service';
import { ReaderController } from './reader.controller';
import { ReaderRateLimitGuard } from './reader-rate-limit.guard';
import { ReaderService } from './reader.service';

@Module({
  imports: [AuthModule],
  controllers: [ReaderController],
  providers: [ReaderService, ReaderAssetProcessorService, PrivateObjectStorageService, ReaderRateLimitGuard],
  exports: [ReaderAssetProcessorService],
})
export class ReaderModule {}
