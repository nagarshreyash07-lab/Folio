import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { ClamAvScannerService } from '../manuscripts/clamav-scanner.service';
import { UploadRateLimitGuard } from '../manuscripts/upload-rate-limit.guard';
import {
  AuthorLicenceController, LicenceAdminController, LicenceEvidenceController, LicenceReviewController,
} from './licence.controller';
import { LicenceService } from './licence.service';

@Module({
  imports: [AuthModule],
  controllers: [AuthorLicenceController, LicenceReviewController, LicenceAdminController, LicenceEvidenceController],
  providers: [LicenceService, PrivateObjectStorageService, ClamAvScannerService, UploadRateLimitGuard],
})
export class LicenceModule {}
