import { IsUUID } from 'class-validator';
export class StartReadingSessionDto {
  @IsUUID() publicationId!: string;
}
