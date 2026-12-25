import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateCheckoutDto {
  @IsUUID()
  publicationId!: string;

  @IsString()
  @MinLength(16)
  @MaxLength(100)
  @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9]+$/)
  coinMinor?: string;
}
