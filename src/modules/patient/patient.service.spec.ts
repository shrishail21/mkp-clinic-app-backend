import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import { PatientService } from './patient.service';

describe('PatientService', () => {
  let service: PatientService;
  let patientModel: any;
  let clinicModel: any;
  let organizationModel: any;

  const organizationId = '507f191e810c19729de860ea';
  const clinicId = '507f191e810c19729de860eb';
  const user = {
    clinicId,
    organizationId,
    organizationRole: OrganizationRole.OWNER,
    role: Role.ADMIN,
  };

  beforeEach(async () => {
    patientModel = {
      create: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      findOneAndUpdate: jest.fn(),
    };
    clinicModel = { findOne: jest.fn() };
    organizationModel = { findById: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PatientService,
        { provide: getModelToken('Patient'), useValue: patientModel },
        { provide: getModelToken('Clinic'), useValue: clinicModel },
        { provide: getModelToken('Organization'), useValue: organizationModel },
      ],
    }).compile();

    service = module.get<PatientService>(PatientService);
  });

  it('creates a patient under the organization and selected clinic', async () => {
    const patient = { _id: new Types.ObjectId(), name: 'Jane Doe' };
    const allergies = [
      {
        name: 'Penicillin',
        category: 'MEDICATION',
        description: 'Penicillin antibiotic allergy',
      },
    ];
    clinicModel.findOne.mockResolvedValue({
      _id: new Types.ObjectId(clinicId),
    });
    patientModel.findOne.mockResolvedValueOnce(null).mockReturnValueOnce({
      sort: () => ({ exec: jest.fn().mockResolvedValue(null) }),
    });
    organizationModel.findById.mockResolvedValue({
      _id: new Types.ObjectId(organizationId),
      name: 'HealSync',
      code: 'HEA-0001',
    });
    patientModel.create.mockResolvedValue(patient);

    const result = await service.createPatient(
      {
        name: 'Jane Doe',
        clinicId,
        phoneNumber: '1234567890',
        bloodGroup: 'O+',
        allergies,
      } as any,
      user,
    );

    expect(patientModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        clinicId: new Types.ObjectId(clinicId),
        organizationId: new Types.ObjectId(organizationId),
        uhid: expect.stringMatching(/^HEA-0001-\d{4}-\d{6}$/),
        bloodGroup: 'O+',
        allergies,
      }),
    );
    expect(patientModel.findOne).toHaveBeenNthCalledWith(2, {
      uhid: {
        $regex: `^HEA-0001-${new Date().getFullYear()}-`,
      },
    });
    expect(result.data).toBe(patient);
  });

  it.each([
    [[]],
    [
      [
        {
          name: 'Penicillin',
          category: 'MEDICATION',
          description: 'Antibiotic allergy',
        },
      ],
    ],
  ])('replaces patient allergy details with %j', async (allergies) => {
    patientModel.findOne.mockResolvedValue({
      _id: new Types.ObjectId('507f191e810c19729de860ec'),
      organizationId: new Types.ObjectId(organizationId),
      phoneNumber: '1234567890',
    });
    patientModel.findOneAndUpdate.mockResolvedValue({});

    await service.updatePatient(
      '507f191e810c19729de860ec',
      { bloodGroup: 'AB-', allergies },
      user,
    );

    expect(patientModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: new Types.ObjectId(organizationId),
      }),
      { $set: { bloodGroup: 'AB-', allergies } },
      { new: true, runValidators: true },
    );
  });

  it('searches shared patients by organization rather than selected clinic', async () => {
    const patients = [{ name: 'Jane Doe' }];
    patientModel.find.mockReturnValue({
      limit: () => ({ exec: jest.fn().mockResolvedValue(patients) }),
    });

    const result = await service.getPatient({ name: 'Jane', clinicId }, user);

    expect(patientModel.find).toHaveBeenCalledWith({
      organizationId: new Types.ObjectId(organizationId),
      delete_status: { $ne: true },
      name: { $regex: 'Jane', $options: 'i' },
    });
    expect(result.data).toEqual(patients);
  });

  it('does not allow patient updates to change organization or clinic ownership', async () => {
    patientModel.findOne.mockResolvedValue({
      _id: new Types.ObjectId('507f191e810c19729de860ec'),
      organizationId: new Types.ObjectId(organizationId),
      phoneNumber: '1234567890',
    });
    patientModel.findOneAndUpdate.mockResolvedValue({ name: 'Updated Name' });

    await service.updatePatient(
      '507f191e810c19729de860ec',
      {
        name: 'Updated Name',
        organizationId: '507f191e810c19729de860ee',
        clinicId: '507f191e810c19729de860ef',
      } as any,
      user,
    );

    expect(patientModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: new Types.ObjectId(organizationId),
      }),
      { $set: { name: 'Updated Name' } },
      { new: true, runValidators: true },
    );
  });

  it('archives a patient without deleting the patient history', async () => {
    const archivedPatient = { delete_status: true };
    patientModel.findOneAndUpdate.mockResolvedValue(archivedPatient);

    const result = await service.deletePatient(
      '507f191e810c19729de860ec',
      user,
    );

    expect(patientModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: new Types.ObjectId(organizationId),
      }),
      {
        $set: { delete_status: true, deletedAt: expect.any(Date) },
        $unset: { expiresAt: 1 },
      },
      { new: true },
    );
    expect(result.data).toBe(archivedPatient);
  });

  it('allows a clinic admin to archive a patient without an organization role', async () => {
    const archivedPatient = { delete_status: true };
    patientModel.findOneAndUpdate.mockResolvedValue(archivedPatient);

    await service.deletePatient('507f191e810c19729de860ec', {
      ...user,
      organizationRole: undefined,
    });

    expect(patientModel.findOneAndUpdate).toHaveBeenCalled();
  });

  it('does not let clinic staff archive a shared patient', async () => {
    await expect(
      service.deletePatient('507f191e810c19729de860ec', {
        ...user,
        organizationRole: undefined,
        role: Role.DOCTOR,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(patientModel.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
