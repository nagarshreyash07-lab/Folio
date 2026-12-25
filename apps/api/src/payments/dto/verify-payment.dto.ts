import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class VerifyPaymentDto {
  @IsString() @MinLength(10) @MaxLength(100) @Matches(/^order_[A-Za-z0-9]+$/)
  razorpay_order_id!: string;
  @IsString() @MinLength(10) @MaxLength(100) @Matches(/^pay_[A-Za-z0-9]+$/)
  razorpay_payment_id!: string;
  @IsString() @MinLength(64) @MaxLength(64) @Matches(/^[a-fA-F0-9]{64}$/)
  razorpay_signature!: string;
}
