import { Module } from '@nestjs/common';
import { LabTestBillingService } from './lab-test-billing.service';
import { LabTestBillingController } from './lab-test-billing.controller';
import { LabTestBillingSchema } from 'src/schema/lab-test-billing.schema';
import { MongooseModule } from '@nestjs/mongoose';
import { ClinicSchema } from 'src/schema/clinic.schema';
import { PatientSchema } from 'src/schema/patient.schema';

@Module({
  imports: [MongooseModule.forFeature([
        { name: 'LabTestBilling', schema: LabTestBillingSchema },
        { name: 'Clinic', schema: ClinicSchema },
        { name: 'Patient', schema: PatientSchema },
      ]),],
  controllers: [LabTestBillingController],
  providers: [LabTestBillingService],
  exports: [LabTestBillingService], 
})
export class LabTestBillingModule {}
