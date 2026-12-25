import { Equals, IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(12) @MaxLength(128) password!: string;
  @IsString() @MinLength(2) @MaxLength(80) displayName!: string;
  @Equals(true, { message: 'You must accept the terms to create an account.' }) acceptTerms!: boolean;
}
