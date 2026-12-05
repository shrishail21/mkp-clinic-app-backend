import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export interface InvoiceItem {
  id: string;
  type: 'service' | 'lab' | 'medicines';
  itemId: string;
  itemName?: string;
  quantity?: number;
  unitPrice: number;
  totalPrice: number;
}

export type InvoiceDocument = Invoice & Document;

export type PaymentMode = 'cash' | 'card' | 'upi';

@Schema({ timestamps: false })
export class InvoicePayment {
  @Prop({ type: String, enum: ['cash', 'card', 'upi'], required: true })
  mode: PaymentMode;
  @Prop({ type: Number, required: true, min: 0.01 })
  amount: number;
  // UPI transaction ID / card slip number. Unique per clinic for UPI.
  @Prop({ type: String, trim: true })
  reference?: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  receivedBy: Types.ObjectId;
  @Prop({ type: Date, default: () => new Date() })
  receivedAt: Date;
  // Client-supplied idempotency key so a double click cannot record the same batch twice.
  @Prop({ type: String })
  batchKey?: string;
}
const PaymentSchema = SchemaFactory.createForClass(InvoicePayment);

@Schema({ timestamps: false })
export class InvoiceRefund {
  @Prop({ type: Number, required: true, min: 0.01 })
  amount: number;
  @Prop({ type: String, enum: ['cash', 'card', 'upi'], required: true })
  mode: PaymentMode;
  @Prop({ type: String, trim: true })
  reference?: string;
  @Prop({ type: String, required: true, trim: true })
  reason: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  refundedBy: Types.ObjectId;
  @Prop({ type: Date, default: () => new Date() })
  refundedAt: Date;
}
const RefundSchema = SchemaFactory.createForClass(InvoiceRefund);

@Schema({ _id: false })
export class InvoiceCancellation {
  @Prop({ type: String, required: true, trim: true })
  reason: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  cancelledBy: Types.ObjectId;
  @Prop({ type: Date, default: () => new Date() })
  cancelledAt: Date;
}
const CancellationSchema = SchemaFactory.createForClass(InvoiceCancellation);

@Schema({ timestamps: false })
export class InvoiceAudit {
  @Prop({ type: String, required: true })
  action: string;
  @Prop({ type: Types.ObjectId, ref: 'User' })
  by?: Types.ObjectId;
  @Prop({ type: Date, default: () => new Date() })
  at: Date;
  @Prop({ type: Object })
  details?: Record<string, unknown>;
}
const AuditSchema = SchemaFactory.createForClass(InvoiceAudit);

@Schema({ timestamps: true, autoIndex: true })
export class Invoice {
  @Prop({ type: Types.ObjectId, ref: 'Patient', set: (value: string | Types.ObjectId) => {
    if (typeof value === 'string') {
      return new Types.ObjectId(value);
    }
    return value;
  }, required: true })
  patientId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', set: (value: string | Types.ObjectId) => {
    if (typeof value === 'string') {
      return new Types.ObjectId(value);
    }
    return value;
  }, required: true })
  doctorId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Clinic', set: (value: string | Types.ObjectId) => {
    if (typeof value === 'string') {
      return new Types.ObjectId(value);
    }
    return value;
  }, required: true })
  clinicId: Types.ObjectId;

  @Prop({ type: [Object], required: true })
  items: InvoiceItem[];

  @Prop({ required: true, default: 0 })
  subtotal: number;

  @Prop({ required: true, default: 0 })
  taxRate: number;

  @Prop({ required: true, default: 0 })
  taxAmount: number;

  @Prop({ required: true, default: 0 })
  totalAmount: number;

  @Prop({ required: true, default: 0 })
  profit: number;

  @Prop({ required: true, default: 0 })
  profitMargin: number;

  @Prop({ required: true, default: 0 })
  actualCostSubtotal: number;

  @Prop({ required: true, default: 0 })
  actualCostTaxAmount: number;

  @Prop({ required: true, default: 0 })
  actualCostTotal: number;

  @Prop({ required: true, default: 'draft' })
  status: string;

  @Prop({ required: true, default: 'cash' })
  paymentMethod: string;

  @Prop({ required: false })
  amountPaid: number;

  @Prop({ required: false})
  amountRemaining: number;

  // ---- Billing v2 (versioned alongside the legacy fields above) ----
  @Prop({ type: Number, default: 1 })
  schemaVersion?: number;

  // Sequential per clinic and financial year; assigned when a draft is finalised.
  @Prop({ type: String, default: undefined })
  billNumber?: string;

  @Prop({ type: String, default: undefined })
  financialYear?: string;

  @Prop({ type: String, trim: true })
  patientName?: string;
  @Prop({ type: String, trim: true })
  patientUhid?: string;
  @Prop({ type: String, trim: true })
  doctorName?: string;
  @Prop({ type: String, trim: true })
  doctorRegistrationNumber?: string;
  @Prop({ type: String, trim: true })
  clinicName?: string;
  @Prop({ type: String, trim: true })
  clinicAddress?: string;
  @Prop({ type: String, trim: true })
  clinicGstin?: string;

  @Prop({ type: Number, default: 0 })
  servicesTaxable?: number;
  @Prop({ type: Number, default: 0 })
  servicesTax?: number;
  @Prop({ type: Number, default: 0 })
  goodsTaxable?: number;
  @Prop({ type: Number, default: 0 })
  goodsTax?: number;
  @Prop({ type: Number, default: 0 })
  discountTotal?: number;
  @Prop({ type: Number, default: 0 })
  roundOff?: number;
  @Prop({ type: [Object], default: [] })
  taxBreakup?: Record<string, unknown>[];

  @Prop({ type: String, trim: true })
  discountReason?: string;
  @Prop({ type: Types.ObjectId, ref: 'User' })
  discountApprovedBy?: Types.ObjectId;

  @Prop({ type: [PaymentSchema], default: [] })
  payments?: InvoicePayment[];
  @Prop({ type: [RefundSchema], default: [] })
  refunds?: InvoiceRefund[];

  @Prop({ type: Number, default: 0 })
  refundedTotal?: number;

  @Prop({ type: CancellationSchema, default: undefined })
  cancellation?: InvoiceCancellation;

  @Prop({ type: [AuditSchema], default: [] })
  auditLog?: InvoiceAudit[];

  // True once medicine stock has been deducted for this bill (so cancel restores it once).
  @Prop({ type: Boolean, default: false })
  stockDeducted?: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ default: false })
  delete_status?: boolean;

  @Prop({ type: Date, default: null })
  deletedAt?: Date;

  // Legacy only: bills are never purged any more, so no TTL index is declared.
  @Prop({ type: Date, default: null })
  expiresAt?: Date;
}

export const InvoiceSchema = SchemaFactory.createForClass(Invoice);

InvoiceSchema.index({ clinicId: 1 });
InvoiceSchema.index({ patientId: 1 });
InvoiceSchema.index({ doctorId: 1 });
InvoiceSchema.index({ clinicId: 1, createdAt: -1 });
InvoiceSchema.index(
  { clinicId: 1, billNumber: 1 },
  { unique: true, partialFilterExpression: { billNumber: { $type: 'string' } } },
);
