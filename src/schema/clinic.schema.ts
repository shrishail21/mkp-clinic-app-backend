import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ClinicDocument = Clinic & Document;

@Schema({ _id: false })
export class UpiSettings {
  @Prop({ default: false })
  enabled: boolean;
  @Prop({ type: String, trim: true, default: null })
  vpa?: string | null;
  @Prop({ type: String, trim: true, default: null })
  displayName?: string | null;
}
const UpiSettingsSchema = SchemaFactory.createForClass(UpiSettings);

@Schema({ _id: false })
export class BillingSettings {
  @Prop({ type: UpiSettingsSchema, default: () => ({}) })
  upi: UpiSettings;
  // Largest bill-level discount reception staff can give without doctor/admin approval.
  @Prop({ type: Number, min: 0, max: 100, default: 10 })
  maxStaffDiscountPercent: number;
  @Prop({ type: String, trim: true, default: null })
  gstin?: string | null;
}
const BillingSettingsSchema = SchemaFactory.createForClass(BillingSettings);

@Schema({ timestamps: true, autoIndex: true })
export class Clinic {
  @Prop({
    type: Types.ObjectId,
    ref: 'Organization',
    required: true,
    index: true,
  })
  organizationId: Types.ObjectId;

  @Prop({ required: true })
  name: string;
  @Prop({ required: true })
  address: string;
  @Prop({ required: true })
  phoneNumber: string;
  @Prop({ required: true })
  email: string;
  @Prop({ type: Date, default: null })
  createdAt: Date;
  @Prop({ type: Date, default: null })
  updatedAt: Date;
  @Prop({ default: false })
  delete_status?: boolean;
  @Prop({ type: Date, default: null })
  deletedAt?: Date;
  @Prop({ type: BillingSettingsSchema, default: () => ({}) })
  billingSettings?: BillingSettings;
}

export const ClinicSchema = SchemaFactory.createForClass(Clinic);
