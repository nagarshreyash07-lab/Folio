import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SecurityModule } from '../security/security.module';
import { AdminWithdrawalsController, MyWithdrawalsController } from './withdrawals.controller';
import { WithdrawalsService } from './withdrawals.service';

@Module({ imports: [AuthModule, SecurityModule], controllers: [MyWithdrawalsController, AdminWithdrawalsController], providers: [WithdrawalsService] })
export class WithdrawalsModule {}
