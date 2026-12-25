import { SecurityModule } from '../security/security.module';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TransferBrowseController, MyTransfersController } from './transfers.controller';
import { TransfersService } from './transfers.service';
@Module({ imports: [AuthModule, SecurityModule], controllers: [TransferBrowseController, MyTransfersController], providers: [TransfersService], exports: [TransfersService] })
export class TransfersModule {}
