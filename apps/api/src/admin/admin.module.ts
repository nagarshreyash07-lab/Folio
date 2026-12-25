import { SecurityModule } from '../security/security.module';
import { AdminResaleController } from './admin-resale.controller';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
@Module({ imports: [AuthModule, SecurityModule], controllers: [AdminController, AdminResaleController], providers: [AdminService] })
export class AdminModule {}
