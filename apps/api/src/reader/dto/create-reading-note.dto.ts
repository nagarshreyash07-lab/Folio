import { IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
export class CreateReadingNoteDto {
  @IsInt() @Min(1) @Max(10000) assetSequence!: number;
  @IsString() @MaxLength(5000) content!: string;
}
