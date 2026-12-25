import { IsOptional, IsString, IsUrl, Length, MaxLength, Matches } from 'class-validator';

export class PublisherProfileDto {
  @IsString() @Length(2, 160)
  name!: string;

  @IsString() @Length(3, 80) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;

  @IsOptional() @IsString() @MaxLength(3000)
  description?: string;

  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(500)
  website?: string;
}
