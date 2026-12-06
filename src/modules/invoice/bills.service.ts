import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Types } from 'mongoose';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import {
  BillingUser,
  isAdminUser,
  isClinicalUser,
} from 'src/shared/functions/billing-permissions';
import {
  calculateBill,
  financialYearOf,
  LineInput,
  round2,
} from './billing-calculator';
import {
  AddPaymentsDto,
  BillLineDto,
  CancelBillDto,
  CreateBillDto,
  ListBillsQueryDto,
  RefundBillDto,
} from './dto/bill.dto';

export type BillActor = BillingUser & {
  id: string | Types.ObjectId;
  clinicId: string;
  organizationId?: string | Types.ObjectId;
};

type ResolvedLine = {
  input: LineInput;
  meta: {
    type: BillLineDto['type'];
    itemId: Types.ObjectId | null;
    itemName: string;
    hsnSac: string | null;
    unit: string | null;
    batchNumber: string | null;
    expiryDate: Date | null;
    actualUnitCost: number;
  };
};

const PAYABLE = ['unpaid', 'partial'];
const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class BillsService implements OnModuleInit {
  private readonly logger = new Logger(BillsService.name);

  constructor(
    @InjectModel('Invoice') private readonly invoiceModel: any,
    @InjectModel('ServicesBilling') private readonly servicesModel: any,
    @InjectModel('LabTestBilling') private readonly labModel: any,
    @InjectModel('MedicinesBilling') private readonly medicinesModel: any,
    @InjectModel('BillCounter') private readonly counterModel: any,
    @InjectModel('Clinic') private readonly clinicModel: any,
    @InjectModel('Patient') private readonly patientModel: any,
    @InjectModel('User') private readonly userModel: any,
    @InjectModel('Prescription') private readonly prescriptionModel: any,
  ) {}

  async onModuleInit() {
    let indexes: Array<{
      name: string;
      key?: Record<string, unknown>;
      expireAfterSeconds?: number;
    }>;
    try {
      indexes = await this.invoiceModel.collection.indexes();
    } catch (error) {
      if ((error as { code?: number }).code === 26) return;
      throw error;
    }

    const expiringInvoiceIndexes = indexes.filter(
      (index) =>
        index.expireAfterSeconds !== undefined &&
        index.key?.expiresAt !== undefined,
    );
    for (const index of expiringInvoiceIndexes) {
      try {
        await this.invoiceModel.collection.dropIndex(index.name);
        this.logger.warn(`Removed invoice TTL index ${index.name}`);
      } catch (error) {
        if ((error as { code?: number }).code !== 27) throw error;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Draft helper: consultation fee and prescribed medicines for the New Bill screen
  // ---------------------------------------------------------------------------
  async getDraft(patientId: string, doctorId: string, actor: BillActor) {
    const clinicId = new Types.ObjectId(actor.clinicId);
    const doctor = await this.findDoctor(doctorId, actor);

    const prescription = await this.prescriptionModel
      .findOne({
        patient: new Types.ObjectId(patientId),
        clinicId,
        delete_status: { $ne: true },
      })
      .sort({ createdAt: -1 })
      .exec();

    const prescribed: Record<string, unknown>[] = [];
    const unmatched: string[] = [];
    for (const drug of prescription?.drug ?? []) {
      const medicine = await this.medicinesModel
        .findOne({
          clinicId,
          medicineName: {
            $regex: `^${escapeRegExp(String(drug.name).trim())}$`,
            $options: 'i',
          },
        })
        .exec();
      if (!medicine) {
        unmatched.push(drug.name);
        continue;
      }
      prescribed.push({
        itemId: String(medicine._id),
        itemName: medicine.medicineName,
        quantity: Math.max(1, parseInt(drug.quantity, 10) || 1),
        rate: medicine.sellingPricePerTablet,
        taxRate: medicine.taxConfigured ? medicine.gstRate : null,
        taxConfigured: medicine.taxConfigured === true,
        taxInclusive: true,
        hsnSac: medicine.hsnCode ?? null,
        stock: medicine.quantity,
        batchNumber: medicine.batchNumber ?? null,
        expiryDate: medicine.expiryDate ?? null,
      });
    }

    return {
      consultation: {
        doctorId: String(doctor._id),
        doctorName: doctor.name,
        registrationNumber: doctor.registrationNumber ?? null,
        fee: doctor.consultationFee ?? null,
        taxRate: 0,
      },
      prescribedMedicines: prescribed,
      unmatchedPrescribedDrugs: unmatched,
    };
  }

  // ---------------------------------------------------------------------------
  // Create
  // ---------------------------------------------------------------------------
  async create(dto: CreateBillDto, actor: BillActor) {
    const clinicId = new Types.ObjectId(actor.clinicId);
    const actorId = new Types.ObjectId(String(actor.id));

    const [clinic, patient, doctor] = await Promise.all([
      this.clinicModel.findOne({ _id: clinicId }).exec(),
      this.patientModel
        .findOne({
          _id: new Types.ObjectId(dto.patientId),
          organizationId: new Types.ObjectId(String(actor.organizationId)),
          delete_status: { $ne: true },
        })
        .exec(),
      this.findDoctor(dto.doctorId, actor),
    ]);
    if (!clinic) throw new NotFoundException('Clinic not found');
    if (!patient) throw new NotFoundException('Patient not found');

    const resolved = await this.resolveLines(dto.lines, clinicId, doctor, actor);
    const { lines, totals } = calculateBill(resolved.map((line) => line.input));

    // Discount policy: needs a reason, and staff are capped by the clinic's own limit.
    let discountApprovedBy: Types.ObjectId | undefined;
    if (totals.discountTotal > 0) {
      if (!dto.discountReason || dto.discountReason.trim().length < 3) {
        throw new BadRequestException('Enter a reason for the discount');
      }
      const limit = clinic.billingSettings?.maxStaffDiscountPercent ?? 10;
      if (totals.discountPercent > limit) {
        if (!isClinicalUser(actor)) {
          throw new ForbiddenException(
            `Discounts above ${limit}% need doctor or admin approval`,
          );
        }
        discountApprovedBy = actorId;
      }
    }

    const items = lines.map((line, index) => {
      const { meta } = resolved[index];
      return {
        lineId: randomUUID(),
        id: meta.itemId ? String(meta.itemId) : undefined,
        type: meta.type,
        kind: line.kind,
        itemId: meta.itemId ? String(meta.itemId) : undefined,
        itemName: meta.itemName,
        hsnSac: meta.hsnSac,
        quantity: line.quantity,
        unit: meta.unit,
        rate: line.rate,
        unitPrice: line.rate,
        discountPercent: line.discountPercent,
        discountAmount: line.discountAmount,
        taxableAmount: line.taxableAmount,
        taxRate: line.taxRate,
        taxInclusive: line.taxInclusive ?? false,
        taxAmount: line.taxAmount,
        cgst: line.cgst,
        sgst: line.sgst,
        lineTotal: line.lineTotal,
        totalPrice: line.lineTotal,
        batchNumber: meta.batchNumber,
        expiryDate: meta.expiryDate,
        actualUnitCost: meta.actualUnitCost,
      };
    });

    const costSubtotal = round2(
      items.reduce((sum, item) => sum + item.actualUnitCost * item.quantity, 0),
    );
    const taxable = round2(totals.servicesTaxable + totals.goodsTaxable);
    const profit = round2(taxable - costSubtotal);

    const goods = items.filter((item) => item.kind === 'goods');
    const deducted = await this.deductStock(goods, clinicId);

    try {
      const now = new Date();
      const { billNumber, financialYear } = await this.nextBillNumber(clinicId, now);
      const invoice = await this.invoiceModel.create({
        patientId: patient._id,
        doctorId: doctor._id,
        clinicId,
        patientName: patient.name,
        patientUhid: patient.uhid ?? null,
        doctorName: doctor.name,
        doctorRegistrationNumber: doctor.registrationNumber ?? null,
        clinicName: clinic.name,
        clinicAddress: clinic.address,
        clinicGstin: clinic.billingSettings?.gstin ?? null,
        items,
        subtotal: totals.subtotal,
        taxRate: 0,
        taxAmount: totals.taxTotal,
        totalAmount: totals.grandTotal,
        profit,
        profitMargin: taxable > 0 ? round2((profit / taxable) * 100) : 0,
        actualCostSubtotal: costSubtotal,
        actualCostTaxAmount: 0,
        actualCostTotal: costSubtotal,
        status: totals.grandTotal === 0 ? 'paid' : 'unpaid',
        paymentMethod: 'cash',
        amountPaid: 0,
        amountRemaining: totals.grandTotal,
        schemaVersion: 2,
        billNumber,
        financialYear,
        servicesTaxable: totals.servicesTaxable,
        servicesTax: totals.servicesTax,
        goodsTaxable: totals.goodsTaxable,
        goodsTax: totals.goodsTax,
        discountTotal: totals.discountTotal,
        roundOff: totals.roundOff,
        taxBreakup: totals.taxBreakup,
        discountReason: dto.discountReason?.trim(),
        discountApprovedBy,
        stockDeducted: deducted.length > 0,
        createdBy: actorId,
        auditLog: [
          {
            action: 'created',
            by: actorId,
            at: now,
            details: { billNumber, grandTotal: totals.grandTotal },
          },
        ],
      });
      return invoice;
    } catch (error) {
      await this.restoreStock(deducted, clinicId);
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // Payments (cash, card, UPI and splits across them)
  // ---------------------------------------------------------------------------
  async addPayments(id: string, dto: AddPaymentsDto, actor: BillActor) {
    const bill = await this.getBill(id, actor);
    const existingBatch = (bill.payments ?? []).some(
      (payment: { batchKey?: string }) => payment.batchKey === dto.idempotencyKey,
    );
    if (existingBatch) return bill; // Same submission replayed: nothing more to record.
    if (!PAYABLE.includes(bill.status)) {
      throw new BadRequestException(
        bill.status === 'cancelled'
          ? 'This bill is cancelled'
          : 'This bill has no outstanding balance',
      );
    }

    const entries = dto.payments.map((payment) => {
      const reference = payment.reference?.trim().toUpperCase();
      if (payment.mode === 'upi' && !reference) {
        throw new BadRequestException(
          'Enter the UPI transaction ID after verifying the payment',
        );
      }
      return { ...payment, amount: round2(payment.amount), reference };
    });

    const upiRefs = entries
      .filter((entry) => entry.mode === 'upi')
      .map((entry) => entry.reference as string);
    if (new Set(upiRefs).size !== upiRefs.length) {
      throw new BadRequestException('The same UPI transaction ID is repeated');
    }
    if (upiRefs.length > 0) {
      const duplicate = await this.invoiceModel.exists({
        clinicId: bill.clinicId,
        payments: { $elemMatch: { mode: 'upi', reference: { $in: upiRefs } } },
      });
      if (duplicate) {
        throw new ConflictException(
          'This UPI transaction ID has already been recorded',
        );
      }
    }

    const total = round2(entries.reduce((sum, entry) => sum + entry.amount, 0));
    if (total > round2(bill.amountRemaining) + 0.001) {
      throw new BadRequestException(
        `Payment of ₹${total} exceeds the outstanding balance of ₹${round2(
          bill.amountRemaining,
        )}`,
      );
    }

    const actorId = new Types.ObjectId(String(actor.id));
    const now = new Date();
    const newPayments = entries.map((entry) => ({
      _id: new Types.ObjectId(),
      mode: entry.mode,
      amount: entry.amount,
      ...(entry.reference ? { reference: entry.reference } : {}),
      receivedBy: actorId,
      receivedAt: now,
      batchKey: dto.idempotencyKey,
    }));
    const modes = new Set<string>([
      ...(bill.payments ?? []).map((payment: { mode: string }) => payment.mode),
      ...entries.map((entry) => entry.mode),
    ]);

    // One atomic step: the balance guard, payment history, totals and status all
    // change together, so two terminals cannot over-collect the same bill.
    const updated = await this.invoiceModel
      .findOneAndUpdate(
        {
          _id: bill._id,
          clinicId: bill.clinicId,
          status: { $in: PAYABLE },
          amountRemaining: { $gte: round2(total - 0.001) },
          'payments.batchKey': { $ne: dto.idempotencyKey },
        },
        [
          {
            $set: {
              payments: {
                $concatArrays: [
                  { $ifNull: ['$payments', []] },
                  { $literal: newPayments },
                ],
              },
              amountPaid: {
                $round: [{ $add: [{ $ifNull: ['$amountPaid', 0] }, total] }, 2],
              },
              amountRemaining: {
                $round: [{ $subtract: ['$amountRemaining', total] }, 2],
              },
              paymentMethod: modes.size > 1 ? 'split' : [...modes][0],
              auditLog: {
                $concatArrays: [
                  { $ifNull: ['$auditLog', []] },
                  [
                    {
                      $literal: {
                        action: 'payment_recorded',
                        by: actorId,
                        at: now,
                        details: {
                          total,
                          modes: entries.map((entry) => entry.mode),
                        },
                      },
                    },
                  ],
                ],
              },
            },
          },
          {
            $set: {
              status: {
                $cond: [{ $lte: ['$amountRemaining', 0] }, 'paid', 'partial'],
              },
            },
          },
        ],
        { new: true, updatePipeline: true },
      )
      .exec();

    if (!updated) {
      // Lost a race with another terminal: report the real, current state.
      const current = await this.getBill(id, actor);
      if (
        (current.payments ?? []).some(
          (payment: { batchKey?: string }) => payment.batchKey === dto.idempotencyKey,
        )
      ) {
        return current;
      }
      throw new ConflictException(
        'The bill changed while recording this payment. Refresh and try again.',
      );
    }
    return updated;
  }

  // ---------------------------------------------------------------------------
  // UPI QR data. The QR never marks a bill paid; staff confirm after checking the bank.
  // ---------------------------------------------------------------------------
  async upiIntent(id: string, amount: number | undefined, actor: BillActor) {
    const bill = await this.getBill(id, actor);
    if (!PAYABLE.includes(bill.status)) {
      throw new BadRequestException('This bill has no outstanding balance');
    }
    const clinic = await this.clinicModel
      .findOne({ _id: bill.clinicId })
      .select('billingSettings name')
      .exec();
    const upi = clinic?.billingSettings?.upi;
    if (!upi?.enabled || !upi.vpa || !upi.displayName) {
      throw new BadRequestException('UPI payments are not set up for this clinic');
    }

    const remaining = round2(bill.amountRemaining);
    const payable = round2(amount ?? remaining);
    if (!(payable > 0) || payable > remaining) {
      throw new BadRequestException(
        `Amount must be between ₹0.01 and the outstanding ₹${remaining}`,
      );
    }
    const reference = bill.billNumber ?? String(bill._id);
    const upiUri =
      `upi://pay?pa=${encodeURIComponent(upi.vpa).replace('%40', '@')}` +
      `&pn=${encodeURIComponent(upi.displayName)}` +
      `&am=${payable.toFixed(2)}&cu=INR&tn=${encodeURIComponent(reference)}`;

    return {
      upiUri,
      amount: payable,
      remaining,
      vpa: upi.vpa,
      payeeName: upi.displayName,
      billNumber: bill.billNumber ?? null,
    };
  }

  // ---------------------------------------------------------------------------
  // Cancel and refund (bills are never deleted)
  // ---------------------------------------------------------------------------
  async cancel(id: string, dto: CancelBillDto, actor: BillActor) {
    if (!isClinicalUser(actor)) {
      throw new ForbiddenException('Only a doctor or admin can cancel a bill');
    }
    const actorId = new Types.ObjectId(String(actor.id));
    const now = new Date();
    const before = await this.invoiceModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          clinicId: new Types.ObjectId(actor.clinicId),
          delete_status: { $ne: true },
          status: { $ne: 'cancelled' },
        },
        {
          $set: {
            status: 'cancelled',
            amountRemaining: 0,
            cancellation: { reason: dto.reason.trim(), cancelledBy: actorId, cancelledAt: now },
          },
          $push: {
            auditLog: {
              action: 'cancelled',
              by: actorId,
              at: now,
              details: { reason: dto.reason.trim() },
            },
          },
        },
        { new: false },
      )
      .exec();

    if (!before) {
      await this.getBill(id, actor); // 404 if it is not this clinic's bill
      throw new BadRequestException('This bill is already cancelled');
    }
    if (before.stockDeducted) {
      await this.restoreStock(
        before.items.filter((item: { kind: string }) => item.kind === 'goods'),
        new Types.ObjectId(actor.clinicId),
      );
    }
    return this.getBill(id, actor);
  }

  async refund(id: string, dto: RefundBillDto, actor: BillActor) {
    if (!isAdminUser(actor) && actor.role !== Role.DOCTOR) {
      throw new ForbiddenException('Only a doctor or admin can record a refund');
    }
    const amount = round2(dto.amount);
    const actorId = new Types.ObjectId(String(actor.id));
    const now = new Date();
    const updated = await this.invoiceModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          clinicId: new Types.ObjectId(actor.clinicId),
          status: 'cancelled',
          $expr: {
            $lte: [
              { $add: [{ $ifNull: ['$refundedTotal', 0] }, amount] },
              { $add: [{ $ifNull: ['$amountPaid', 0] }, 0.001] },
            ],
          },
        },
        {
          $inc: { refundedTotal: amount },
          $push: {
            refunds: {
              amount,
              mode: dto.mode,
              reference: dto.reference?.trim(),
              reason: dto.reason.trim(),
              refundedBy: actorId,
              refundedAt: now,
            },
            auditLog: {
              action: 'refund_recorded',
              by: actorId,
              at: now,
              details: { amount, mode: dto.mode },
            },
          },
        },
        { new: true },
      )
      .exec();
    if (!updated) {
      const bill = await this.getBill(id, actor);
      throw new BadRequestException(
        bill.status !== 'cancelled'
          ? 'Cancel the bill before recording a refund'
          : 'Refund is more than the amount collected on this bill',
      );
    }
    return updated;
  }

  // ---------------------------------------------------------------------------
  // Reading: list, one bill, patient ledger, collection summary
  // ---------------------------------------------------------------------------
  async getBill(id: string, actor: BillActor) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Bill not found');
    const bill = await this.invoiceModel
      .findOne({
        _id: new Types.ObjectId(id),
        clinicId: new Types.ObjectId(actor.clinicId),
        delete_status: { $ne: true },
      })
      .exec();
    if (!bill) throw new NotFoundException('Bill not found');
    if (bill.schemaVersion !== 2 && bill.amountRemaining == null) {
      const amountPaid = round2(bill.amountPaid ?? 0);
      const amountRemaining = round2(
        Math.max((bill.totalAmount ?? 0) - amountPaid, 0),
      );
      await this.invoiceModel
        .updateOne(
          {
            _id: bill._id,
            clinicId: bill.clinicId,
            amountRemaining: null,
          },
          {
            $set: {
              amountPaid,
              amountRemaining,
              status:
                amountRemaining === 0
                  ? 'paid'
                  : amountPaid > 0
                    ? 'partial'
                    : 'unpaid',
            },
          },
        )
        .exec();
      bill.amountPaid = amountPaid;
      bill.amountRemaining = amountRemaining;
    }
    return bill;
  }

  async list(query: ListBillsQueryDto, actor: BillActor) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const filter: Record<string, unknown> = {
      clinicId: new Types.ObjectId(actor.clinicId),
      delete_status: { $ne: true },
      status: { $ne: 'draft' },
    };
    if (query.status) filter.status = query.status;
    if (query.search?.trim()) {
      const pattern = { $regex: escapeRegExp(query.search.trim()), $options: 'i' };
      filter.$or = [{ billNumber: pattern }, { patientName: pattern }];
    }
    const range = this.dateRange(query.from, query.to);
    if (range) filter.createdAt = range;

    const [data, total] = await Promise.all([
      this.invoiceModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-auditLog -taxBreakup')
        .exec(),
      this.invoiceModel.countDocuments(filter),
    ]);
    return {
      data,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async ledger(patientId: string, actor: BillActor) {
    const bills = await this.invoiceModel
      .find({
        patientId: new Types.ObjectId(patientId),
        clinicId: new Types.ObjectId(actor.clinicId),
        delete_status: { $ne: true },
        status: { $ne: 'draft' },
      })
      .sort({ createdAt: -1 })
      .limit(200)
      .exec();
    const live = bills.filter((bill: { status: string }) => bill.status !== 'cancelled');
    const sum = (pick: (bill: any) => number) =>
      round2(live.reduce((total: number, bill: any) => total + pick(bill), 0));
    return {
      bills,
      totals: {
        billed: sum((bill) => bill.totalAmount ?? 0),
        paid: sum((bill) => bill.amountPaid ?? 0),
        due: sum((bill) => bill.amountRemaining ?? 0),
      },
    };
  }

  async summary(day: string | undefined, actor: BillActor) {
    const clinicId = new Types.ObjectId(actor.clinicId);
    const today = new Date();
    const dayKey =
      day ??
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
        today.getDate(),
      ).padStart(2, '0')}`;
    const range = this.dateRange(dayKey, dayKey) as { $gte: Date; $lte: Date };
    const base = { clinicId, delete_status: { $ne: true } };

    const [received, refunded, created, dues] = await Promise.all([
      this.invoiceModel.aggregate([
        { $match: { ...base, 'payments.receivedAt': range } },
        { $unwind: '$payments' },
        { $match: { 'payments.receivedAt': range } },
        { $group: { _id: '$payments.mode', amount: { $sum: '$payments.amount' } } },
      ]),
      this.invoiceModel.aggregate([
        { $match: { ...base, 'refunds.refundedAt': range } },
        { $unwind: '$refunds' },
        { $match: { 'refunds.refundedAt': range } },
        { $group: { _id: '$refunds.mode', amount: { $sum: '$refunds.amount' } } },
      ]),
      this.invoiceModel.aggregate([
        { $match: { ...base, createdAt: range, status: { $ne: 'draft' } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.invoiceModel.aggregate([
        { $match: { ...base, status: { $in: PAYABLE } } },
        {
          $group: {
            _id: null,
            amount: {
              $sum: {
                $ifNull: [
                  '$amountRemaining',
                  { $subtract: ['$totalAmount', { $ifNull: ['$amountPaid', 0] }] },
                ],
              },
            },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const byMode: Record<string, number> = { cash: 0, upi: 0, card: 0 };
    for (const row of received) byMode[row._id] = round2((byMode[row._id] ?? 0) + row.amount);
    for (const row of refunded) byMode[row._id] = round2((byMode[row._id] ?? 0) - row.amount);

    return {
      date: dayKey,
      collection: {
        total: round2(Object.values(byMode).reduce((sum, value) => sum + value, 0)),
        byMode,
      },
      pendingDues: { amount: round2(dues[0]?.amount ?? 0), bills: dues[0]?.count ?? 0 },
      billsCreated: created.reduce((sum: number, row: { count: number }) => sum + row.count, 0),
      billsCancelled: created.find((row: { _id: string }) => row._id === 'cancelled')?.count ?? 0,
    };
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------
  private dateRange(from?: string, to?: string) {
    if (!from && !to) return undefined;
    const start = new Date(`${from ?? to}T00:00:00`);
    const end = new Date(`${to ?? from}T23:59:59.999`);
    return { $gte: start, $lte: end };
  }

  private async findDoctor(doctorId: string, actor: BillActor) {
    const doctor = await this.userModel
      .findOne({
        _id: new Types.ObjectId(doctorId),
        organizationId: new Types.ObjectId(String(actor.organizationId)),
        $or: [
          {
            clinicId: new Types.ObjectId(actor.clinicId),
            role: { $in: [Role.DOCTOR, Role.ADMIN] },
          },
          {
            role: Role.ADMIN,
            organizationRole: {
              $in: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
            },
          },
        ],
        delete_status: { $ne: true },
      })
      .exec();
    if (!doctor) throw new NotFoundException('Doctor not found');
    return doctor;
  }

  private async resolveLines(
    lines: BillLineDto[],
    clinicId: Types.ObjectId,
    doctor: { name: string; consultationFee?: number | null },
    actor: BillActor,
  ): Promise<ResolvedLine[]> {
    const idsOf = (type: BillLineDto['type']) => [
      ...new Set(lines.filter((l) => l.type === type && l.itemId).map((l) => l.itemId as string)),
    ].map((id) => new Types.ObjectId(id));
    const load = async (model: any, type: BillLineDto['type']) => {
      const ids = idsOf(type);
      if (!ids.length) return new Map<string, any>();
      const docs = await model.find({ _id: { $in: ids }, clinicId }).exec();
      return new Map<string, any>(docs.map((doc: any) => [String(doc._id), doc]));
    };
    const [services, labs, medicines] = await Promise.all([
      load(this.servicesModel, 'service'),
      load(this.labModel, 'lab'),
      load(this.medicinesModel, 'medicine'),
    ]);
    const clinical = isClinicalUser(actor);

    return lines.map((line): ResolvedLine => {
      const need = (map: Map<string, any>, label: string) => {
        const master = line.itemId ? map.get(line.itemId) : undefined;
        if (!master) throw new BadRequestException(`${label} not found in this clinic's price list`);
        return master;
      };
      let kind: 'service' | 'goods' = 'service';
      let name: string;
      let rate: number;
      let taxRate = 0;
      let hsnSac: string | null = null;
      let unit: string | null = null;
      let batchNumber: string | null = null;
      let expiryDate: Date | null = null;
      let cost = 0;
      let itemId: Types.ObjectId | null = line.itemId ? new Types.ObjectId(line.itemId) : null;

      switch (line.type) {
        case 'consultation':
          if (doctor.consultationFee == null && line.rate == null) {
            throw new BadRequestException(
              `Consultation fee is not set for Dr. ${doctor.name}. Add it in the doctor's settings.`,
            );
          }
          name = `Consultation - Dr. ${doctor.name}`;
          rate = doctor.consultationFee ?? 0;
          itemId = null;
          break;
        case 'service': {
          const master = need(services, 'Service');
          if (master.taxConfigured !== true || !Number.isFinite(master.gstRate)) {
            throw new BadRequestException(
              `${master.serviceName} needs an admin-reviewed GST rate before it can be billed`,
            );
          }
          name = master.serviceName;
          rate = master.sellingPrice;
          taxRate = master.gstRate;
          hsnSac = master.sacCode ?? null;
          cost = master.actualPrice ?? 0;
          break;
        }
        case 'lab': {
          const master = need(labs, 'Lab test');
          if (master.taxConfigured !== true || !Number.isFinite(master.gstRate)) {
            throw new BadRequestException(
              `${master.testName} needs an admin-reviewed GST rate before it can be billed`,
            );
          }
          name = master.testName;
          rate = master.sellingPrice;
          taxRate = master.gstRate;
          hsnSac = master.sacCode ?? null;
          cost = master.actualPrice ?? 0;
          break;
        }
        case 'medicine': {
          const master = need(medicines, 'Medicine');
          if (master.taxConfigured !== true || !Number.isFinite(master.gstRate)) {
            throw new BadRequestException(
              `${master.medicineName} needs an admin-reviewed GST rate before it can be billed`,
            );
          }
          if (master.expiryDate && new Date(master.expiryDate) < new Date()) {
            throw new BadRequestException(`${master.medicineName} (batch ${master.batchNumber ?? '-'}) has expired`);
          }
          kind = 'goods';
          name = master.medicineName;
          rate = master.sellingPricePerTablet;
          taxRate = master.gstRate;
          hsnSac = master.hsnCode ?? null;
          unit = master.unit ?? null;
          batchNumber = master.batchNumber ?? null;
          expiryDate = master.expiryDate ?? null;
          cost = master.actualPricePerTablet ?? 0;
          break;
        }
        default: {
          if (!clinical) {
            throw new ForbiddenException('Only a doctor or admin can add a custom item');
          }
          if (!line.itemName?.trim() || line.rate == null) {
            throw new BadRequestException('A custom item needs a name and a rate');
          }
          name = line.itemName.trim();
          rate = line.rate;
          taxRate = line.taxRate ?? 0;
          hsnSac = line.hsnSac ?? null;
          itemId = null;
        }
      }

      if (line.type !== 'custom' && line.rate != null && round2(line.rate) !== round2(rate)) {
        if (!clinical) {
          throw new ForbiddenException('Only a doctor or admin can change a rate');
        }
        rate = line.rate;
      }

      return {
        input: {
          kind,
          quantity: line.quantity,
          rate,
          discountPercent: line.discountPercent,
          taxRate,
          taxInclusive: line.type === 'medicine',
        },
        meta: { type: line.type, itemId, itemName: name, hsnSac, unit, batchNumber, expiryDate, actualUnitCost: cost },
      };
    });
  }

  private async deductStock(
    goods: { itemId?: string | Types.ObjectId; quantity: number; itemName?: string }[],
    clinicId: Types.ObjectId,
  ) {
    const done: typeof goods = [];
    try {
      for (const line of goods) {
        const result = await this.medicinesModel.updateOne(
          { _id: new Types.ObjectId(String(line.itemId)), clinicId, quantity: { $gte: line.quantity } },
          { $inc: { quantity: -line.quantity } },
        );
        if (result.modifiedCount !== 1) {
          throw new BadRequestException(`Not enough stock for ${line.itemName}`);
        }
        done.push(line);
      }
    } catch (error) {
      await this.restoreStock(done, clinicId);
      throw error;
    }
    return done;
  }

  private async restoreStock(
    goods: { itemId?: string | Types.ObjectId; quantity: number }[],
    clinicId: Types.ObjectId,
  ) {
    for (const line of goods) {
      try {
        await this.medicinesModel.updateOne(
          { _id: new Types.ObjectId(String(line.itemId)), clinicId },
          { $inc: { quantity: line.quantity } },
        );
      } catch (error) {
        this.logger.error(
          `Could not restore stock for ${String(line.itemId)}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async nextBillNumber(clinicId: Types.ObjectId, date: Date) {
    const financialYear = financialYearOf(date);
    const bump = () =>
      this.counterModel
        .findOneAndUpdate(
          { clinicId, financialYear },
          { $inc: { seq: 1 } },
          { upsert: true, new: true },
        )
        .exec();
    let counter;
    try {
      counter = await bump();
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      counter = await bump(); // Two first bills of the year raced to create the counter.
    }
    return {
      financialYear,
      billNumber: `INV/${financialYear}/${String(counter.seq).padStart(5, '0')}`,
    };
  }
}
