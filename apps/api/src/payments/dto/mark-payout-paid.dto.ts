import { IsString, MaxLength, MinLength } from 'class-validator';
export class MarkPayoutPaidDto {
  @IsString() @MinLength(4) @MaxLength(150)
  externalReference!: string;
}
