import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateServicesBillingDto {
    @IsString()
    serviceName: string;
    @IsNumber()
    actualPrice: number;
    @IsNumber()
    sellingPrice: number;
    @IsString()
    clinicId: string;
    @IsOptional()
    @IsString()
    sacCode?: string;
    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(100)
    gstRate?: number;
    @IsOptional()
    @IsIn(['consultation', 'procedure'])
    category?: string;
}
