import { IsString, MaxLength, MinLength } from 'class-validator';

export class RevokeLicenceDto {
  @IsString() @MinLength(8) @MaxLength(2000)
  reason!: string;
}
