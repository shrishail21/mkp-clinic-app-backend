import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Appointment,
  AppointmentSchema,
} from '../../schema/appointment.schema';
import { User, UserSchema } from '../../schema/user.schema';
import { AppointmentService } from './appointment.service';
import { AppointmentController } from './appointment.controller';
import { Clinic, ClinicSchema } from '../../schema/clinic.schema';
import { Patient, PatientSchema } from '../../schema/patient.schema';
import { WhatsappService } from '../../shared/services/whatsapp.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Appointment.name, schema: AppointmentSchema },
      { name: User.name, schema: UserSchema },
      { name: Clinic.name, schema: ClinicSchema },
      { name: Patient.name, schema: PatientSchema },
    ]),
  ],
  controllers: [AppointmentController],
  providers: [AppointmentService, WhatsappService],
  exports: [AppointmentService],
})
export class AppointmentModule {}
