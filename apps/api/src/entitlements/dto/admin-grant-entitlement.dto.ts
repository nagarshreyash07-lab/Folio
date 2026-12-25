import { IsDateString, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class AdminGrantEntitlementDto {
  @IsUUID() userId!: string;
  @IsUUID() publicationId!: string;
  @IsString() @MinLength(10) @MaxLength(500) reason!: string;
  @IsOptional() @IsDateString() expiresAt?: string;
}
