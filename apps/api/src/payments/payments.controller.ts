import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import type { Request } from 'express';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import { CreateRefundDto } from './dto/create-refund.dto';
import { ReviewReasonDto } from './dto/review-reason.dto';
import { CreatePayoutDto } from './dto/create-payout.dto';
import { MarkPayoutPaidDto } from './dto/mark-payout-paid.dto';
import { PaymentsService } from './payments.service';

class ResaleCheckoutDto {
  @IsUUID() listingId!: string;
  @IsUUID() idempotencyKey!: string;
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  coinMinor?: string;
}
class SellerPaidDto { @IsString() @Length(3, 120) externalReference!: string; }

type WebhookRequest = Request & { rawBody?: Buffer };

@Controller('payments')
@UseGuards(SessionGuard)
export class PaymentAccountController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('checkout')
  checkout(@Req() request: Request, @Body() dto: CreateCheckoutDto) {
    return this.payments.createCheckout(request.user!.id, dto);
  }

  @Post('resale-checkout')
  resaleCheckout(@Req() request: Request, @Body() dto: ResaleCheckoutDto) {
    return this.payments.createResaleCheckout(request.user!.id, dto.listingId, dto.idempotencyKey, dto.coinMinor);
  }

  @Post('orders/:orderId/verify')
  verify(@Req() request: Request, @Param('orderId', new ParseUUIDPipe()) orderId: string, @Body() dto: VerifyPaymentDto) {
    return this.payments.verifyCheckout(request.user!.id, orderId, dto);
  }

  @Get('orders')
  orders(@Req() request: Request) { return this.payments.getMyOrders(request.user!.id); }

  @Get('earnings')
  earnings(@Req() request: Request) { return this.payments.getAuthorEarnings(request.user!.id); }
}

@Controller('payments/webhooks')
export class RazorpayWebhookController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('razorpay')
  receive(
    @Req() request: WebhookRequest,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.payments.handleWebhook(request.rawBody, signature, eventId, body as never);
  }
}

@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
export class AdminFinanceController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('finance/reconciliation')
  reconciliation() { return this.payments.getFinanceReconciliation(); }

  @Post('finance/refunds/:refundId/reconcile')
  reconcileRefund(@Param('refundId', new ParseUUIDPipe()) id: string) { return this.payments.reconcileProcessedRefund(id); }

  @Post('finance/webhooks/:eventId/retry')
  retryWebhook(@Req() request: Request, @Param('eventId', new ParseUUIDPipe()) id: string, @Body() dto: ReviewReasonDto) {
    return this.payments.retryWebhookEvent(request.user!.id, id, dto.reason);
  }

  @Post('payments/orders/:orderId/refunds')
  refund(@Req() request: Request, @Param('orderId', new ParseUUIDPipe()) orderId: string, @Body() dto: CreateRefundDto) {
    return this.payments.createRefund(request.user!.id, orderId, dto);
  }

  @Post('royalties/:royaltyId/payable')
  markPayable(@Req() request: Request, @Param('royaltyId', new ParseUUIDPipe()) id: string, @Body() dto: ReviewReasonDto) {
    return this.payments.markRoyaltyPayable(request.user!.id, id, dto.reason);
  }

  @Post('finance/seller-proceeds/:id/paid')
  sellerPaid(@Req() request: Request, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: SellerPaidDto) {
    return this.payments.markSellerProceedsPaid(request.user!.id, id, dto.externalReference);
  }

  @Post('payouts')
  payout(@Req() request: Request, @Body() dto: CreatePayoutDto) {
    return this.payments.createPayout(request.user!.id, dto);
  }

  @Post('payouts/:payoutId/paid')
  markPaid(@Req() request: Request, @Param('payoutId', new ParseUUIDPipe()) id: string, @Body() dto: MarkPayoutPaidDto) {
    return this.payments.markPayoutPaid(request.user!.id, id, dto);
  }

  @Post('payouts/:payoutId/cancel')
  cancel(@Req() request: Request, @Param('payoutId', new ParseUUIDPipe()) id: string, @Body() dto: ReviewReasonDto) {
    return this.payments.cancelPayout(request.user!.id, id, dto.reason);
  }
}
