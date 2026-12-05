import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type BillCounterDocument = BillCounter & Document;

// One counter document per clinic and financial year gives gap-free bill numbers.
@Schema({ timestamps: true })
export class BillCounter {
  @Prop({ type: Types.ObjectId, ref: 'Clinic', required: true })
  clinicId: Types.ObjectId;
  @Prop({ type: String, required: true })
  financialYear: string;
  @Prop({ type: Number, default: 0 })
  seq: number;
}

export const BillCounterSchema = SchemaFactory.createForClass(BillCounter);
BillCounterSchema.index({ clinicId: 1, financialYear: 1 }, { unique: true });
