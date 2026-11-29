import { IsEmail, IsString } from 'class-validator';

export class AddOrganizationClinicDto {
  @IsString()
  name: string;

  @IsString()
  address: string;

  @IsString()
  phoneNumber: string;

  @IsEmail()
  email: string;
}
