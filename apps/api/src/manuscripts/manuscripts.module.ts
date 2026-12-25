import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { ClamAvScannerService } from './clamav-scanner.service';
import { DocumentValidationService } from './document-validation.service';
import { ManuscriptController } from './manuscript.controller';
import { ManuscriptService } from './manuscript.service';
import { UploadRateLimitGuard } from './upload-rate-limit.guard';

@Module({
  imports: [AuthModule],
  controllers: [ManuscriptController],
  providers: [ManuscriptService, PrivateObjectStorageService, DocumentValidationService, ClamAvScannerService, UploadRateLimitGuard],
})
export class ManuscriptsModule {}
