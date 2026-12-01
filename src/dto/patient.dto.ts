import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsDateString,
  IsArray,
  IsObject,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { Gender } from '../schema/patient.schema';
import { AllergyDto } from './allergy.dto';

export class PatientDto {
  @IsString()
  name: string;

  @IsEnum(Gender)
  gender: Gender;

  @IsDateString()
  birthday: Date;

  @IsString()
  phoneNumber: string;

  @IsNumber()
  weight: number;

  @IsString()
  clinicId: string;

  @IsString()
  @IsOptional()
  address: string;

  @IsString()
  @IsOptional()
  bloodPressure: string;

  @IsNumber()
  @IsOptional()
  pulseRate: number;

  @IsNumber()
  @IsOptional()
  bloodSugarLevel: number;

  @IsString()
  @IsOptional()
  bloodGroup?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AllergyDto)
  allergies?: AllergyDto[];
}
