import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
export class CreatePayoutDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsUUID('4', { each: true })
  royaltyIds!: string[];
  @IsOptional() @IsString() @MaxLength(1000)
  notes?: string;
}
