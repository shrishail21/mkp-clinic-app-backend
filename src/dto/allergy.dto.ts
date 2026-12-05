import { IsNotEmpty, IsString, Matches, IsArray, IsOptional } from 'class-validator';

export class AllergyDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  name: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  category: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  description: string;

  @IsArray()
  @IsOptional()
  synonyms?: string[];
}
