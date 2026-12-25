import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateRefundDto {
  @IsString() @Matches(/^[1-9][0-9]{0,14}$/)
  amountMinor!: string;
  @IsString() @MinLength(5) @MaxLength(500)
  reason!: string;
  @IsString() @MinLength(16) @MaxLength(100) @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;
}
