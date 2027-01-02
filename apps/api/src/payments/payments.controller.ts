import { UserRateLimit } from '../security/user-rate-limit.guard';
import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, Length, Matches, MaxLength, MinLength } from 'class-validator';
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
class GiftCheckoutDto {
  @IsUUID() recipientUserId!: string;
  @IsUUID() publicationId!: string;
  @IsString() @MinLength(16) @MaxLength(100) @Matches(/^[A-Za-z0-9._:-]+$/) idempotencyKey!: string;
}
class CoinGiftDto {
  @IsUUID() connectionId!: string;
  @IsUUID() publicationId!: string;
  @IsString() @MinLength(16) @MaxLength(100) @Matches(/^[A-Za-z0-9._:-]+$/) idempotencyKey!: string;
}

type WebhookRequest = Request & { rawBody?: Buffer };

@Controller('payments')
@UseGuards(SessionGuard)
export class PaymentAccountController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('checkout')
  @UseGuards(UserRateLimit('checkout', 20, 600))
  checkout(@Req() request: Request, @Body() dto: CreateCheckoutDto) {
    return this.payments.createCheckout(request.user!.id, dto);
  }

  @Post('orders/:orderId/sync')
  @UseGuards(UserRateLimit('order-sync', 30, 600))
  sync(@Req() request: Request, @Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.payments.syncOrder(request.user!.id, orderId);
  }

  @Post('resale-checkout')
  @UseGuards(UserRateLimit('checkout', 20, 600))
  resaleCheckout(@Req() request: Request, @Body() dto: ResaleCheckoutDto) {
    return this.payments.createResaleCheckout(request.user!.id, dto.listingId, dto.idempotencyKey, dto.coinMinor);
  }

  @Post('gifts/checkout')
  giftCheckout(@Req() request: Request, @Body() dto: GiftCheckoutDto) {
    return this.payments.createGiftCheckout(request.user!.id, dto);
  }

  @Post('gifts')
  coinGift(@Req() request: Request, @Body() dto: CoinGiftDto) {
    return this.payments.createCoinGift(request.user!.id, dto);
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

  @Get('finance/orders')
  refundableOrders() { return this.payments.listRefundableOrders(); }

  @Get('payments/gifts')
  gifts() { return this.payments.listGifts(); }

  @Post('payments/gifts/:orderId/reverse')
  reverseGift(@Req() request: Request, @Param('orderId', new ParseUUIDPipe()) orderId: string, @Body() dto: ReviewReasonDto) {
    return this.payments.reverseGift(request.user!.id, orderId, dto.reason);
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
