import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { LicenceReviewDecision } from '@prisma/client';

export class ReviewLicenceDto {
  @IsIn([LicenceReviewDecision.APPROVE, LicenceReviewDecision.REQUEST_CHANGES, LicenceReviewDecision.REJECT])
  decision!: LicenceReviewDecision;

  @IsString() @MinLength(8) @MaxLength(2000)
  publicReason!: string;

  @IsString() @MaxLength(5000)
  internalNotes!: string;
}
