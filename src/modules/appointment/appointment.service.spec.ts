import { Types } from 'mongoose';
import { CreateAppointmentDto } from '../../dto/create-appointment.dto';
import { AppointmentService } from './appointment.service';
import { OrganizationRole, Role } from '../../schema/user.schema';

describe('AppointmentService', () => {
  it('allows an organization owner to provide care at another clinic in the organization', async () => {
    const organizationId = new Types.ObjectId();
    const clinicId = new Types.ObjectId();
    const ownerId = new Types.ObjectId();
    const clinicQuery = {
      select: jest.fn(),
      exec: jest.fn().mockResolvedValue({ _id: clinicId, organizationId }),
    };
    clinicQuery.select.mockReturnValue(clinicQuery);
    const doctorQuery = {
      select: jest.fn(),
      exec: jest.fn().mockResolvedValue({ _id: ownerId }),
    };
    doctorQuery.select.mockReturnValue(doctorQuery);
    const nameLookup = {
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ name: 'Name' }),
      }),
    };
    const clinicModel = {
      findOne: jest.fn().mockReturnValue(clinicQuery),
      findById: jest.fn().mockReturnValue(nameLookup),
    };
    const userModel = {
      findOne: jest.fn().mockReturnValue(doctorQuery),
      findById: jest.fn().mockReturnValue(nameLookup),
    };
    const appointmentModel = Object.assign(
      jest.fn().mockImplementation((appointment) => ({
        save: jest.fn().mockResolvedValue(appointment),
      })),
      { findOne: jest.fn().mockResolvedValue(null) },
    );
    const whatsappService = {
      sendAppointmentConfirmation: jest.fn().mockResolvedValue(undefined),
    };
    const patientModel = {
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockResolvedValue({ name: 'Ravi', phoneNumber: '9876543210' }),
        }),
      }),
    };
    const service = new AppointmentService(
      appointmentModel as never,
      userModel as never,
      clinicModel as never,
      patientModel as never,
      whatsappService as never,
    );
    const appointment: CreateAppointmentDto = {
      patientId: new Types.ObjectId().toString(),
      clinicId: clinicId.toString(),
      doctorId: ownerId.toString(),
      date: new Date('2026-10-24T00:00:00.000Z'),
      timeFrom: '09:00',
      timeTo: '09:30',
    };

    await service.create(appointment);
    await new Promise((resolve) => setImmediate(resolve));

    expect(whatsappService.sendAppointmentConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        phone: '9876543210',
        patientName: 'Ravi',
        timeFrom: '09:00',
      }),
    );
    expect(userModel.findOne).toHaveBeenCalledWith({
      _id: ownerId,
      delete_status: { $ne: true },
      $or: [
        {
          clinicId,
          role: { $in: [Role.DOCTOR, Role.ADMIN] },
        },
        {
          organizationId,
          role: Role.ADMIN,
          organizationRole: {
            $in: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
          },
        },
      ],
    });
    expect(appointmentModel).toHaveBeenCalledWith(
      expect.objectContaining({ doctorId: ownerId.toString() }),
    );
  });
});
