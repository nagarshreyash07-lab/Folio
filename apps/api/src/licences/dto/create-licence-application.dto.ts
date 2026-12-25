import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsEnum,
  IsObject, IsOptional, IsString, Matches, MaxLength, MinLength,
  ValidateNested,
} from 'class-validator';
import { LicenceRightType, TerritoryMode } from '@prisma/client';

export class LicenceRightInputDto {
  @IsEnum(LicenceRightType)
  rightType!: LicenceRightType;

  @IsBoolean()
  allowed!: boolean;

  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;
}

export class CreateLicenceApplicationDto {
  @IsString() @MinLength(2) @MaxLength(100)
  licenceType!: string;

  @IsString() @MinLength(2) @MaxLength(160)
  rightsHolderName!: string;

  @IsString() @MinLength(2) @MaxLength(80)
  ownershipBasis!: string;

  @IsOptional() @IsString() @MaxLength(500)
  sourceReference?: string;

  @IsEnum(TerritoryMode)
  territoryMode!: TerritoryMode;

  @IsArray() @ArrayMaxSize(250) @ArrayUnique() @IsString({ each: true }) @Matches(/^[A-Z]{2}$/, { each: true })
  territories!: string[];

  @IsOptional() @IsDateString()
  validFrom?: string;

  @IsOptional() @IsDateString()
  expiresAt?: string;

  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => LicenceRightInputDto)
  rights!: LicenceRightInputDto[];
}
