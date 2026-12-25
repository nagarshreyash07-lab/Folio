import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CatalogueQueryDto {
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @IsString() @MaxLength(80)
  category?: string;

  @IsOptional() @IsString() @MaxLength(8)
  language?: string;

  @IsOptional() @IsIn(['recent', 'title', 'featured'])
  sort: 'recent' | 'title' | 'featured' = 'recent';

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000)
  page = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(48)
  pageSize = 24;
}
