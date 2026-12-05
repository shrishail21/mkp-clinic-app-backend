import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const BILL_LINE_TYPES = [
  'consultation',
  'service',
  'lab',
  'medicine',
  'custom',
] as const;
export const PAYMENT_MODES = ['cash', 'card', 'upi'] as const;

export class BillLineDto {
  @IsIn(BILL_LINE_TYPES)
  type: (typeof BILL_LINE_TYPES)[number];

  // Master item id. For a consultation this is not needed: the fee comes from the doctor.
  @IsOptional()
  @IsMongoId()
  itemId?: string;

  // Only used for custom lines, which need a clinical user.
  @IsOptional()
  @IsString()
  @MaxLength(120)
  itemName?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100000)
  quantity: number;

  // Rate override; only a doctor or admin may change a master rate.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  // Custom lines only.
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  taxRate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  hsnSac?: string;
}

export class CreateBillDto {
  @IsMongoId()
  patientId: string;

  @IsMongoId()
  doctorId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => BillLineDto)
  lines: BillLineDto[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  discountReason?: string;
}

export class PaymentEntryDto {
  @IsIn(PAYMENT_MODES)
  mode: (typeof PAYMENT_MODES)[number];

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  // UPI transaction ID (required for UPI) or card slip number.
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9\-_/]{6,40}$/, {
    message: 'Reference must be 6-40 letters, numbers, - _ or /',
  })
  reference?: string;
}

export class AddPaymentsDto {
  // Generated once per "collect" attempt so a double click or retry cannot record it twice.
  @IsString()
  @Matches(/^[A-Za-z0-9\-_]{8,64}$/)
  idempotencyKey: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => PaymentEntryDto)
  payments: PaymentEntryDto[];
}

export class CancelBillDto {
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason: string;
}

export class RefundBillDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @IsIn(PAYMENT_MODES)
  mode: (typeof PAYMENT_MODES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  reference?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason: string;
}

export class ListBillsQueryDto {
  @IsOptional()
  @IsIn(['paid', 'partial', 'unpaid', 'cancelled'])
  status?: 'paid' | 'partial' | 'unpaid' | 'cancelled';

  @IsOptional()
  @IsString()
  @MaxLength(60)
  search?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @Min(1)
  @Max(50)
  limit?: number = 10;
}

export class UpiSettingsDto {
  @IsOptional()
  enabled?: boolean;

  @IsOptional()
  @Matches(/^$|^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,31}$/, {
    message: 'Enter a valid UPI ID, for example clinic@okaxis',
  })
  vpa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  displayName?: string;
}

export class UpdateBillingSettingsDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => UpiSettingsDto)
  upi?: UpiSettingsDto;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  maxStaffDiscountPercent?: number;

  @IsOptional()
  @Matches(/^$|^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, {
    message: 'Enter a valid 15-character GSTIN',
  })
  gstin?: string;
}
