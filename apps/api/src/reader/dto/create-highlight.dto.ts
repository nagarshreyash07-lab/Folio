import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
export class CreateHighlightDto {
  @IsInt() @Min(1) @Max(10000) assetSequence!: number;
  @IsInt() @Min(0) @Max(10_000_000) startOffset!: number;
  @IsInt() @Min(1) @Max(10_000_000) endOffset!: number;
  @IsString() @MaxLength(2000) selectedText!: string;
  @IsOptional() @IsString() @Matches(/^#[0-9a-fA-F]{6}$/) color?: string;
}
