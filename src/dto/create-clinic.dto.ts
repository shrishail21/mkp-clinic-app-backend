import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateClinicDto {
  @IsOptional()
  @IsString()
  organizationName?: string;

  @IsString()
  name: string;

  @IsString()
  address: string;

  @IsString()
  phoneNumber: string;

  @IsEmail()
  email: string;

  @IsString()
  adminName: string;

  @IsString()
  @MinLength(8)
  password: string;
}
