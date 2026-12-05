import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import mongoose, { Types } from 'mongoose';
import { BillCounterSchema } from 'src/schema/bill-counter.schema';
import { ClinicSchema } from 'src/schema/clinic.schema';
import { InvoiceSchema } from 'src/schema/invoice.schema';
import { LabTestBillingSchema } from 'src/schema/lab-test-billing.schema';
import { MedicinesBillingSchema } from 'src/schema/medicines-billing.schema';
import { PatientSchema } from 'src/schema/patient.schema';
import { PrescriptionSchema } from 'src/schema/prescriptions.schema';
import { ServicesBillingSchema } from 'src/schema/servicesBilling.schem';
import { UserSchema } from 'src/schema/user.schema';
import { BillActor, BillsService } from './bills.service';
import { InvoiceService } from './invoice.service';

// Runs only against a throwaway MongoDB: BILLING_TEST_MONGO_URI=mongodb://127.0.0.1:27099/bills_test
const uri = process.env.BILLING_TEST_MONGO_URI;
const suite = uri ? describe : describe.skip;

suite('BillsService (real MongoDB)', () => {
  let service: BillsService;
  const m = (name: string, schema: mongoose.Schema) => mongoose.model(name, schema);
  let models: Record<string, any>;

  const orgId = new Types.ObjectId();
  const clinicA = new Types.ObjectId();
  const clinicB = new Types.ObjectId();
  let doctor: any;
  let doctorB: any;
  let patient: any;
  let consult: any;
  let xray: any;
  let cosmetic: any;
  let paracetamol: any;

  const actor = (role: string, clinicId = clinicA, id = new Types.ObjectId()): BillActor => ({
    id,
    role: role as any,
    clinicId: String(clinicId),
    organizationId: String(orgId),
  });
  const receptionist = actor('Receptionist');
  const admin = actor('Admin');
  const key = () => `key-${new Types.ObjectId()}`;

  beforeAll(async () => {
    await mongoose.connect(uri as string);
    await mongoose.connection.dropDatabase();
    models = {
      Invoice: m('Invoice', InvoiceSchema),
      ServicesBilling: m('ServicesBilling', ServicesBillingSchema),
      LabTestBilling: m('LabTestBilling', LabTestBillingSchema),
      MedicinesBilling: m('MedicinesBilling', MedicinesBillingSchema),
      BillCounter: m('BillCounter', BillCounterSchema),
      Clinic: m('Clinic', ClinicSchema),
      Patient: m('Patient', PatientSchema),
      User: m('User', UserSchema),
      Prescription: m('Prescription', PrescriptionSchema),
    };
    await Promise.all(Object.values(models).map((model) => model.init()));
    service = new BillsService(
      models.Invoice, models.ServicesBilling, models.LabTestBilling,
      models.MedicinesBilling, models.BillCounter, models.Clinic,
      models.Patient, models.User, models.Prescription,
    );

    const clinicFields = { organizationId: orgId, address: 'x', phoneNumber: '1234567890', email: 'c@x.com' };
    await models.Clinic.create([
      {
        ...clinicFields, _id: clinicA, name: 'Clinic A',
        billingSettings: { upi: { enabled: true, vpa: 'abcclinic@okaxis', displayName: 'ABC Clinic' }, maxStaffDiscountPercent: 10 },
      },
      { ...clinicFields, _id: clinicB, name: 'Clinic B' },
    ]);
    doctor = await models.User.create({
      name: 'Rao', email: 'rao@x.com', password: 'x', role: 'Doctor',
      organizationId: orgId, clinicId: clinicA, consultationFee: 500, registrationNumber: 'MMC-1',
    });
    doctorB = await models.User.create({
      name: 'Clinic B Doctor', email: 'doctor-b@x.com', password: 'x', role: 'Doctor',
      organizationId: orgId, clinicId: clinicB, consultationFee: 300,
    });
    patient = await models.Patient.create({
      name: 'Ram', organizationId: orgId, clinicId: clinicA, uhid: 'U-1',
      gender: 'Male', birthday: new Date('2000-01-01'), phoneNumber: '9999999999', weight: 60,
    });
    xray = await models.ServicesBilling.create({ serviceName: 'Dressing', actualPrice: 50, sellingPrice: 200, gstRate: 0, taxConfigured: true, clinicId: clinicA });
    cosmetic = await models.ServicesBilling.create({ serviceName: 'Peel', actualPrice: 300, sellingPrice: 1000, gstRate: 18, taxConfigured: true, clinicId: clinicA });
    consult = await models.LabTestBilling.create({ testName: 'CBC', actualPrice: 80, sellingPrice: 300, gstRate: 0, taxConfigured: true, clinicId: clinicA });
    paracetamol = await models.MedicinesBilling.create({
      medicineName: 'Paracetamol 500', quantity: 100, actualPricePerTablet: 1, sellingPricePerTablet: 2,
      gstRate: 5, taxConfigured: true, hsnCode: '3004', batchNumber: 'B1', expiryDate: new Date(Date.now() + 365 * 864e5), clinicId: clinicA,
    });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const newBill = (lines: any[], by = receptionist, extra: any = {}) =>
    service.create({ patientId: String(patient._id), doctorId: String(doctor._id), lines, ...extra }, by);
  const consultation = { type: 'consultation', quantity: 1 } as const;
  const medicine = (quantity: number) => ({ type: 'medicine', itemId: String(paracetamol._id), quantity }) as any;

  describe('creating bills', () => {
    it('fills the consultation fee from the doctor and keeps exempt services apart from taxable goods', async () => {
      const bill = await newBill([consultation, medicine(10)]);

      expect(bill.billNumber).toMatch(/^INV\/\d{4}-\d{2}\/00001$/);
      expect(bill.servicesTaxable).toBe(500);
      expect(bill.servicesTax).toBe(0);
      expect(bill.goodsTaxable).toBe(19.05);
      expect(bill.goodsTax).toBe(0.95);
      expect(bill.totalAmount).toBe(520);
      expect(bill.amountRemaining).toBe(520);
      expect(bill.status).toBe('unpaid');
      expect(bill.items.map((i: any) => i.kind)).toEqual(['service', 'goods']);
      expect(bill.items[1]).toMatchObject({ hsnSac: '3004', batchNumber: 'B1', taxRate: 5, taxInclusive: true });
    });

    it('numbers bills sequentially per clinic', async () => {
      const second = await newBill([consultation]);
      expect(second.billNumber).toMatch(/\/00002$/);
      const other = await service.create(
        { patientId: String(patient._id), doctorId: String(doctorB._id), lines: [{ type: 'custom', itemName: 'x', rate: 10, quantity: 1 }] },
        actor('Admin', clinicB),
      );
      expect(other.billNumber).toMatch(/\/00001$/);
    });

    it('deducts stock and refuses a bill that exceeds it', async () => {
      const before = (await models.MedicinesBilling.findById(paracetamol._id)).quantity;
      await newBill([medicine(5)]);
      expect((await models.MedicinesBilling.findById(paracetamol._id)).quantity).toBe(before - 5);

      await expect(newBill([consultation, medicine(100000)])).rejects.toThrow(BadRequestException);
      expect((await models.MedicinesBilling.findById(paracetamol._id)).quantity).toBe(before - 5);
    });

    it('taxes a cosmetic service at its own master rate', async () => {
      const bill = await newBill([{ type: 'service', itemId: String(cosmetic._id), quantity: 1 }]);
      expect(bill.servicesTax).toBe(180);
      expect(bill.totalAmount).toBe(1180);
    });

    it('lets only a clinical user change a rate or add a custom item', async () => {
      await expect(newBill([{ type: 'service', itemId: String(xray._id), quantity: 1, rate: 1 }])).rejects.toThrow(ForbiddenException);
      await expect(newBill([{ type: 'custom', itemName: 'Misc', rate: 10, quantity: 1 }])).rejects.toThrow(ForbiddenException);
      const bill = await newBill([{ type: 'custom', itemName: 'Misc', rate: 10, quantity: 1 }], admin);
      expect(bill.totalAmount).toBe(10);
    });

    it('requires a reason for a discount and caps staff at the clinic limit', async () => {
      const line = (discountPercent: number) => ({ type: 'service', itemId: String(xray._id), quantity: 1, discountPercent }) as any;
      await expect(newBill([line(5)])).rejects.toThrow(BadRequestException);
      const ok = await newBill([line(5)], receptionist, { discountReason: 'Regular patient' });
      expect(ok.totalAmount).toBe(190);
      await expect(newBill([line(25)], receptionist, { discountReason: 'Friend' })).rejects.toThrow(ForbiddenException);
      const approved = await newBill([line(25)], admin, { discountReason: 'Hardship' });
      expect(approved.discountApprovedBy).toBeDefined();
    });

    it('marks a zero-value bill (such as a free revisit) as paid straight away', async () => {
      const zero = await newBill([{ type: 'custom', itemName: 'Free revisit', rate: 0, quantity: 1 }], admin);
      expect(zero.status).toBe('paid');
      expect(zero.amountRemaining).toBe(0);
    });

    it('rejects a consultation when the doctor has no fee', async () => {
      const unpriced = await models.User.create({
        name: 'New', email: 'new@x.com', password: 'x', role: 'Doctor', organizationId: orgId, clinicId: clinicA,
      });

      it('refuses to bill medicine without an admin-reviewed GST rate', async () => {
        const unconfigured = await models.MedicinesBilling.create({
          medicineName: 'Unreviewed medicine', quantity: 20, actualPricePerTablet: 1,
          sellingPricePerTablet: 2, gstRate: 5, taxConfigured: false, clinicId: clinicA,
        });

        it('requires an admin-reviewed rate for services and laboratory tests', async () => {
          const service = await models.ServicesBilling.create({
            serviceName: 'Unreviewed procedure', actualPrice: 10, sellingPrice: 20,
            gstRate: 0, taxConfigured: false, clinicId: clinicA,
          });
          const lab = await models.LabTestBilling.create({
            testName: 'Unreviewed lab', actualPrice: 10, sellingPrice: 20,
            gstRate: 0, taxConfigured: false, clinicId: clinicA,
          });

          await expect(
            newBill([{ type: 'service', itemId: String(service._id), quantity: 1 }]),
          ).rejects.toThrow(/admin-reviewed GST rate/);
          await expect(
            newBill([{ type: 'lab', itemId: String(lab._id), quantity: 1 }]),
          ).rejects.toThrow(/admin-reviewed GST rate/);
        });

        await expect(
          newBill([{ type: 'medicine', itemId: String(unconfigured._id), quantity: 1 }]),
        ).rejects.toThrow(/admin-reviewed GST rate/);
      });
      await expect(
        service.create({ patientId: String(patient._id), doctorId: String(unpriced._id), lines: [consultation] }, receptionist),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('collecting payments', () => {
    it('records a split payment, then settles the balance', async () => {
      const bill = await newBill([consultation]); // 500
      const afterSplit = await service.addPayments(String(bill._id), {
        idempotencyKey: key(),
        payments: [{ mode: 'cash', amount: 200 }, { mode: 'upi', amount: 100, reference: 'upi1234567890' }],
      }, receptionist);
      expect(afterSplit).toMatchObject({ status: 'partial', amountPaid: 300, amountRemaining: 200, paymentMethod: 'split' });
      expect(afterSplit.payments[1].reference).toBe('UPI1234567890');

      const settled = await service.addPayments(String(bill._id), {
        idempotencyKey: key(), payments: [{ mode: 'card', amount: 200, reference: 'SLIP-0001' }],
      }, receptionist);
      expect(settled).toMatchObject({ status: 'paid', amountPaid: 500, amountRemaining: 0 });
      expect(settled.payments).toHaveLength(3);
      expect(settled.auditLog.map((a: any) => a.action)).toEqual(['created', 'payment_recorded', 'payment_recorded']);
    });

    it('rejects overpayment, a UPI payment with no transaction ID, and paying a paid bill', async () => {
      const bill = await newBill([consultation]);
      const id = String(bill._id);
      await expect(service.addPayments(id, { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 500.01 }] }, receptionist)).rejects.toThrow(/exceeds/);
      await expect(service.addPayments(id, { idempotencyKey: key(), payments: [{ mode: 'upi', amount: 100 }] }, receptionist)).rejects.toThrow(/transaction ID/);
      await service.addPayments(id, { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 500 }] }, receptionist);
      await expect(service.addPayments(id, { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 1 }] }, receptionist)).rejects.toThrow(/no outstanding/);
    });

    it('refuses a UPI transaction ID that was already recorded, in any case', async () => {
      const [a, b] = [await newBill([consultation]), await newBill([consultation])];
      await service.addPayments(String(a._id), { idempotencyKey: key(), payments: [{ mode: 'upi', amount: 500, reference: 'DUPREF123456' }] }, receptionist);
      await expect(
        service.addPayments(String(b._id), { idempotencyKey: key(), payments: [{ mode: 'upi', amount: 500, reference: 'dupref123456' }] }, receptionist),
      ).rejects.toThrow(ConflictException);
    });

    it('does not record the same submission twice', async () => {
      const bill = await newBill([consultation]);
      const dto = { idempotencyKey: key(), payments: [{ mode: 'cash' as const, amount: 100 }] };
      await service.addPayments(String(bill._id), dto, receptionist);
      const replay = await service.addPayments(String(bill._id), dto, receptionist);
      expect(replay.amountPaid).toBe(100);
      expect(replay.payments).toHaveLength(1);
    });

    it('lets only one of two simultaneous full payments succeed', async () => {
      const bill = await newBill([consultation]);
      const attempt = () =>
        service.addPayments(String(bill._id), { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 500 }] }, receptionist);
      const results = await Promise.allSettled([attempt(), attempt()]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const stored = await models.Invoice.findById(bill._id);
      expect(stored).toMatchObject({ amountPaid: 500, amountRemaining: 0, status: 'paid' });
      expect(stored.payments).toHaveLength(1);
    });
  });

  describe('UPI QR data', () => {
    it('builds the URI from the clinic UPI ID and the exact outstanding amount', async () => {
      const bill = await newBill([consultation, medicine(10)]); // 520
      await service.addPayments(String(bill._id), { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 20 }] }, receptionist);
      const intent = await service.upiIntent(String(bill._id), undefined, receptionist);
      expect(intent.amount).toBe(500);
      expect(intent.upiUri).toBe(`upi://pay?pa=abcclinic@okaxis&pn=ABC%20Clinic&am=500.00&cu=INR&tn=${encodeURIComponent(bill.billNumber)}`);
    });

    it('does not mark the bill paid, and rejects an amount above the balance', async () => {
      const bill = await newBill([consultation]);
      await service.upiIntent(String(bill._id), 100, receptionist);
      expect((await models.Invoice.findById(bill._id)).status).toBe('unpaid');
      await expect(service.upiIntent(String(bill._id), 600, receptionist)).rejects.toThrow(BadRequestException);
    });

    it('fails clearly when the clinic has no UPI set up', async () => {
      const patientB = await models.Patient.create({
        name: 'B', organizationId: orgId, clinicId: clinicB, uhid: 'U-B', gender: 'Male',
        birthday: new Date('2000-01-01'), phoneNumber: '8888888888', weight: 50,
      });
      const bill = await service.create(
        { patientId: String(patientB._id), doctorId: String(doctorB._id), lines: [{ type: 'custom', itemName: 'x', rate: 100, quantity: 1 }] },
        actor('Admin', clinicB),
      );
      await expect(service.upiIntent(String(bill._id), undefined, actor('Admin', clinicB))).rejects.toThrow(/not set up/);
    });
  });

  describe('cancelling and refunding', () => {
    it('keeps the bill, restores stock, and records who cancelled and why', async () => {
      const before = (await models.MedicinesBilling.findById(paracetamol._id)).quantity;
      const bill = await newBill([medicine(10)]);
      await expect(service.cancel(String(bill._id), { reason: 'Wrong patient' }, receptionist)).rejects.toThrow(ForbiddenException);

      const cancelled = await service.cancel(String(bill._id), { reason: 'Wrong patient' }, admin);
      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.cancellation.reason).toBe('Wrong patient');
      expect(cancelled.auditLog.slice(-1)[0].action).toBe('cancelled');
      expect((await models.MedicinesBilling.findById(paracetamol._id)).quantity).toBe(before);
      expect(await models.Invoice.exists({ _id: bill._id })).toBeTruthy();

      await expect(service.cancel(String(bill._id), { reason: 'Again please' }, admin)).rejects.toThrow(/already cancelled/);
      await expect(service.addPayments(String(bill._id), { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 1 }] }, receptionist)).rejects.toThrow(/cancelled/);
    });

    it('refunds up to what was collected and no more', async () => {
      const bill = await newBill([consultation]);
      await service.addPayments(String(bill._id), { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 300 }] }, receptionist);
      await expect(service.refund(String(bill._id), { amount: 100, mode: 'cash', reason: 'Too early' }, admin)).rejects.toThrow(/Cancel the bill/);
      await service.cancel(String(bill._id), { reason: 'Patient left' }, admin);
      await service.refund(String(bill._id), { amount: 200, mode: 'cash', reason: 'Patient left' }, admin);
      await expect(service.refund(String(bill._id), { amount: 150, mode: 'cash', reason: 'Patient left' }, admin)).rejects.toThrow(/more than/);
      const done = await service.refund(String(bill._id), { amount: 100, mode: 'cash', reason: 'Patient left' }, admin);
      expect(done.refundedTotal).toBe(300);
    });

    it('legacy edit and delete cannot touch a v2 bill', async () => {
      const bill = await newBill([consultation]);
      const legacy = new InvoiceService(models.Invoice, models.MedicinesBilling);
      expect(() => legacy.remove(String(bill._id), String(clinicA))).toThrow(BadRequestException);
      expect(await legacy.update(String(bill._id), { totalAmount: 1 } as any, String(clinicA))).toBeNull();
      const stored = await models.Invoice.findById(bill._id);
      expect(stored).toMatchObject({ totalAmount: 500, delete_status: false });
    });

    it('keeps legacy bills and allows audited collection and cancellation', async () => {
      const legacyBill = await models.Invoice.create({
        patientId: patient._id,
        doctorId: doctor._id,
        clinicId: clinicA,
        patientName: patient.name,
        items: [],
        subtotal: 100,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 100,
        profit: 100,
        profitMargin: 100,
        actualCostSubtotal: 0,
        actualCostTaxAmount: 0,
        actualCostTotal: 0,
        status: 'unpaid',
        paymentMethod: 'cash',
        amountPaid: 0,
        delete_status: false,
      });

      const initialized = await service.getBill(String(legacyBill._id), receptionist);
      expect(initialized.amountRemaining).toBe(100);

      await service.addPayments(
        String(legacyBill._id),
        { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 40 }] },
        receptionist,
      );
      const cancelled = await service.cancel(
        String(legacyBill._id),
        { reason: 'Legacy audit check' },
        admin,
      );
      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.amountPaid).toBe(40);
      expect(cancelled.auditLog.slice(-1)[0].action).toBe('cancelled');
      expect(await models.Invoice.exists({ _id: legacyBill._id })).toBeTruthy();
    });
  });

  describe('clinic isolation and reporting', () => {
    it('never shows another clinic a bill', async () => {
      const bill = await newBill([consultation]);
      await expect(service.getBill(String(bill._id), actor('Admin', clinicB))).rejects.toThrow(NotFoundException);
      await expect(service.addPayments(String(bill._id), { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 1 }] }, actor('Admin', clinicB))).rejects.toThrow(NotFoundException);
      await expect(service.cancel(String(bill._id), { reason: 'Nope nope' }, actor('Admin', clinicB))).rejects.toThrow(/not found|already/i);
    });

    it('summarises today by payment mode, net of refunds, with pending dues', async () => {
      await models.Invoice.deleteMany({});
      const a = await newBill([consultation]);
      await service.addPayments(String(a._id), { idempotencyKey: key(), payments: [{ mode: 'cash', amount: 300 }, { mode: 'upi', amount: 100, reference: 'SUMREF000001' }] }, receptionist);
      const b = await newBill([consultation]);
      await service.addPayments(String(b._id), { idempotencyKey: key(), payments: [{ mode: 'card', amount: 500, reference: 'CARD-0001' }] }, receptionist);
      await service.cancel(String(b._id), { reason: 'Duplicate bill' }, admin);
      await service.refund(String(b._id), { amount: 500, mode: 'card', reason: 'Duplicate bill' }, admin);

      const summary = await service.summary(undefined, receptionist);
      expect(summary.collection.byMode).toEqual({ cash: 300, upi: 100, card: 0 });
      expect(summary.collection.total).toBe(400);
      expect(summary.pendingDues).toEqual({ amount: 100, bills: 1 });
      expect(summary.billsCreated).toBe(2);
      expect(summary.billsCancelled).toBe(1);

      const paid = await service.list({ status: 'paid' } as any, receptionist);
      expect(paid.pagination.total).toBe(0);
      const searched = await service.list({ search: 'inv/', status: 'cancelled' } as any, receptionist);
      expect(searched.data).toHaveLength(1);
    });

    it('builds a patient ledger that leaves cancelled bills out of the totals', async () => {
      const ledger = await service.ledger(String(patient._id), receptionist);
      expect(ledger.bills).toHaveLength(2);
      expect(ledger.totals).toEqual({ billed: 500, paid: 300 + 100, due: 100 });
    });

    it('suggests prescribed medicines that match the stock list', async () => {
      await models.Prescription.create({
        patient: patient._id, clinicId: clinicA, patientName: 'Ram', weight: 60,
        drug: [
          { name: 'paracetamol 500', content: 'x', company: 'y', quantity: '6', frequency: '1-0-1', remarks: 'after food' },
          { name: 'Unlisted drug', content: 'x', company: 'y', quantity: '3', frequency: '1-0-1', remarks: 'after food' },
        ],
      });
      const draft = await service.getDraft(String(patient._id), String(doctor._id), receptionist);
      expect(draft.consultation).toMatchObject({ fee: 500, doctorName: 'Rao', registrationNumber: 'MMC-1' });
      expect(draft.prescribedMedicines[0]).toMatchObject({ itemName: 'Paracetamol 500', quantity: 6, taxRate: 5, batchNumber: 'B1' });
      expect(draft.unmatchedPrescribedDrugs).toEqual(['Unlisted drug']);
    });
  });
});
