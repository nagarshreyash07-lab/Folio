import { IsBoolean } from 'class-validator';
export class FeaturePublicationDto { @IsBoolean() featured!: boolean; }
