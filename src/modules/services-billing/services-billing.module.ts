import { Module } from '@nestjs/common';
import { ServicesBillingService } from './services-billing.service';
import { ServicesBillingController } from './services-billing.controller';
import { ServicesBillingSchema } from 'src/schema/servicesBilling.schem';
import { MongooseModule } from '@nestjs/mongoose';
import { ClinicSchema } from 'src/schema/clinic.schema';
import { PatientSchema } from 'src/schema/patient.schema';

@Module({
  imports: [MongooseModule.forFeature([
        { name: 'ServicesBilling', schema: ServicesBillingSchema },
        { name: 'Clinic', schema: ClinicSchema },
        { name: 'Patient', schema: PatientSchema },
      ]),],
  controllers: [ServicesBillingController],
  providers: [ServicesBillingService],
  exports: [ServicesBillingService], 
})
export class ServicesBillingModule {}
