import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type MedicinesBillingDocument = MedicinesBilling & Document;

@Schema({ timestamps: true })
export class MedicinesBilling {
    @Prop({ required: true, trim: true })
    medicineName: string;
    @Prop({ required: true })
    quantity: number;
    @Prop({ required: true })
    actualPricePerTablet: number;
    @Prop({ required: true })
    sellingPricePerTablet: number;
    // Tax data is stored per item (never hard-coded) and editable by an admin.
    @Prop({ type: String, trim: true, default: null })
    hsnCode?: string | null;
    @Prop({ type: Number, min: 0, max: 100, default: undefined })
    gstRate?: number | null;
    @Prop({ type: Boolean, default: false })
    taxConfigured: boolean;
    @Prop({ type: String, trim: true, default: null })
    batchNumber?: string | null;
    @Prop({ type: Date, default: null })
    expiryDate?: Date | null;
    @Prop({ type: String, trim: true, default: 'tablet' })
    unit?: string;
    @Prop({ type: Types.ObjectId, ref: 'Clinic', set: (value: string | Types.ObjectId) => {
    if (typeof value === 'string') {
      return new Types.ObjectId(value);
    }
    return value;
  } })
    clinicId: Types.ObjectId;
}

export const MedicinesBillingSchema = SchemaFactory.createForClass(MedicinesBilling);

MedicinesBillingSchema.index({ clinicId: 1 });
