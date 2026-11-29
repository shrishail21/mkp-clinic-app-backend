import { Module } from '@nestjs/common';
import { MedicinesBillingService } from './medicines-billing.service';
import { MedicinesBillingController } from './medicines-billing.controller';
import { MedicinesBillingSchema } from 'src/schema/medicines-billing.schema';
import { MongooseModule } from '@nestjs/mongoose';
import { ClinicSchema } from 'src/schema/clinic.schema';
import { PatientSchema } from 'src/schema/patient.schema';

@Module({
  imports: [MongooseModule.forFeature([
        { name: 'MedicinesBilling', schema: MedicinesBillingSchema },
        { name: 'Clinic', schema: ClinicSchema },
        { name: 'Patient', schema: PatientSchema },
      ]),],
  controllers: [MedicinesBillingController],
  providers: [MedicinesBillingService],
  exports: [MedicinesBillingService], 
})
export class MedicinesBillingModule {}
