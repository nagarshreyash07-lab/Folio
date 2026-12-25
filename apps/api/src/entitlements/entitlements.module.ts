import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EntitlementAdminController, LibraryController } from './entitlement.controller';
import { EntitlementService } from './entitlement.service';

@Module({
  imports: [AuthModule],
  controllers: [LibraryController, EntitlementAdminController],
  providers: [EntitlementService],
  exports: [EntitlementService],
})
export class EntitlementsModule {}
