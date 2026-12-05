import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateMedicinesBillingDto {
    @IsString()
    medicineName: string;
    @IsNumber()
    quantity: number;
    @IsNumber()
    actualPricePerTablet: number;
    @IsNumber()
    sellingPricePerTablet: number;
    @IsString()
    clinicId: string;
    @IsOptional()
    @IsString()
    hsnCode?: string;
    @IsOptional()
    @IsNumber()
    @Min(0)
    @Max(100)
    gstRate?: number;
    @IsOptional()
    @IsString()
    batchNumber?: string;
    @IsOptional()
    @IsDateString()
    expiryDate?: string;
    @IsOptional()
    @IsString()
    unit?: string;
}
