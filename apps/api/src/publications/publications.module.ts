import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';
import { ClamAvScannerService } from '../manuscripts/clamav-scanner.service';
import { UploadRateLimitGuard } from '../manuscripts/upload-rate-limit.guard';
import {
  AuthorPublicController, CatalogueController, PublicationAdminController,
  PublicationController, PublisherAdminController, PublisherProfileController, PublisherPublicController,
} from './publication.controller';
import { PublicationService } from './publication.service';

@Module({
  imports: [AuthModule],
  controllers: [
    PublicationController, CatalogueController, AuthorPublicController,
    PublisherPublicController, PublisherProfileController, PublicationAdminController, PublisherAdminController,
  ],
  providers: [PublicationService, PrivateObjectStorageService, ClamAvScannerService, UploadRateLimitGuard],
})
export class PublicationsModule {}
