import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
export class CreateBookmarkDto {
  @IsInt() @Min(1) @Max(10000) assetSequence!: number;
  @IsOptional() @IsString() @MaxLength(160) label?: string;
}
