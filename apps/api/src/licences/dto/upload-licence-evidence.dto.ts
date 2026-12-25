import { IsEnum } from 'class-validator';
import { LicenceEvidenceType } from '@prisma/client';

export class UploadLicenceEvidenceDto {
  @IsEnum(LicenceEvidenceType)
  documentType!: LicenceEvidenceType;
}
