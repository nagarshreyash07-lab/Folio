import { IsInt, Max, Min } from 'class-validator';
export class UpdateReadingProgressDto {
  @IsInt() @Min(1) @Max(10000) assetSequence!: number;
  @IsInt() @Min(0) @Max(10000) progressBasisPoints!: number;
}
