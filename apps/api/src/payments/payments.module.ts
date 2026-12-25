import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PaymentAccountController, RazorpayWebhookController, AdminFinanceController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayProvider } from './razorpay.provider';

@Module({
  imports: [AuthModule],
  controllers: [PaymentAccountController, RazorpayWebhookController, AdminFinanceController],
  providers: [PaymentsService, RazorpayProvider],
})
export class PaymentsModule {}
