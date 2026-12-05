import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { InvoiceService } from './invoice.service';
import { InvoiceController } from './invoice.controller';
import { BillsService } from './bills.service';
import { BillsController } from './bills.controller';
import { InvoiceSchema } from 'src/schema/invoice.schema';
import { MedicinesBillingSchema } from 'src/schema/medicines-billing.schema';
import { ServicesBillingSchema } from 'src/schema/servicesBilling.schem';
import { LabTestBillingSchema } from 'src/schema/lab-test-billing.schema';
import { BillCounterSchema } from 'src/schema/bill-counter.schema';
import { PrescriptionSchema } from 'src/schema/prescriptions.schema';
import { InvoiceAnalyticsService } from './invoice-analytics.service';
import { InvoiceAnalyticsController } from './invoice-analytics.controller';
import { UserSchema } from 'src/schema/user.schema';
import { ClinicSchema } from 'src/schema/clinic.schema';
import { PatientSchema } from 'src/schema/patient.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'Invoice', schema: InvoiceSchema },
      { name: 'MedicinesBilling', schema: MedicinesBillingSchema },
      { name: 'ServicesBilling', schema: ServicesBillingSchema },
      { name: 'LabTestBilling', schema: LabTestBillingSchema },
      { name: 'BillCounter', schema: BillCounterSchema },
      { name: 'Prescription', schema: PrescriptionSchema },
      { name: 'User', schema: UserSchema },
      { name: 'Clinic', schema: ClinicSchema },
      { name: 'Patient', schema: PatientSchema },
    ]),
  ],
  controllers: [InvoiceController, InvoiceAnalyticsController, BillsController],
  providers: [InvoiceService, InvoiceAnalyticsService, BillsService],
  exports: [InvoiceService, InvoiceAnalyticsService, BillsService],
})
export class InvoiceModule {}
