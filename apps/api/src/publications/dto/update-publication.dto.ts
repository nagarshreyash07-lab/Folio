import {
  ArrayMaxSize, IsArray, IsDateString, IsOptional, IsString, IsUUID, Length, Matches, MaxLength,
} from 'class-validator';

export class UpdatePublicationDto {
  @IsOptional() @IsString() @Length(2, 200)
  title?: string;

  @IsOptional() @IsString() @MaxLength(200)
  subtitle?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @Matches(/^[a-z]{2,3}(-[A-Z]{2})?$/)
  language?: string;

  @IsOptional() @IsString() @Matches(/^[0-9Xx-]{10,17}$/)
  isbn?: string;

  @IsOptional() @IsString() @MaxLength(80)
  edition?: string;

  @IsOptional() @IsDateString()
  publicationDate?: string;

  // Monetary values are integer minor units (paise for INR), never floating point.
  @IsOptional() @IsString() @Matches(/^\d{1,12}$/)
  priceMinor?: string;

  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(5, { message: 'Choose no more than five categories.' })
  @IsString({ each: true }) @MaxLength(80, { each: true })
  categorySlugs?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(10, { message: 'Add no more than ten tags.' })
  @IsString({ each: true }) @MaxLength(30, { each: true })
  tags?: string[];

  @IsOptional() @IsUUID()
  publisherProfileId?: string | null;
}
