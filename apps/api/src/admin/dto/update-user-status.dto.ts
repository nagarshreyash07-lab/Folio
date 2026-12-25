import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
export class UpdateUserStatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED']) status!: 'ACTIVE' | 'SUSPENDED';
  @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}
