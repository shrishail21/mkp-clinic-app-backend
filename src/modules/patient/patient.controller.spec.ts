import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles/roles.guard';
import { PatientController } from './patient.controller';
import { PatientService } from './patient.service';

describe('PatientController', () => {
  let controller: PatientController;
  let service: PatientService;

  const mockPatientService = {
    createPatient: jest.fn().mockResolvedValue({
      status: 201,
      message: 'Patient created successfully',
      data: { name: 'John Doe' },
      error: null,
    }),
    getPatient: jest.fn().mockResolvedValue({
      status: 200,
      message: 'Patients retrieved successfully',
      data: [{ name: 'John Doe' }],
      error: null,
    }),
    getSinglePatient: jest.fn().mockResolvedValue({
      status: 200,
      message: 'Patient retrieved successfully',
      data: { id: 1, name: 'John Doe' },
      error: null,
    }),
    updatePatient: jest.fn().mockResolvedValue({
      status: 200,
      message: 'Patient updated successfully',
    }),
    deletePatient: jest.fn().mockResolvedValue({
      status: 200,
      message: 'Patient archived successfully',
    }),
  };
  const request = {
    user: {
      id: '507f191e810c19729de860eb',
      clinicId: '507f191e810c19729de860ec',
      organizationId: '507f191e810c19729de860ed',
      organizationRole: 'Owner',
      role: 'Admin',
    },
  } as Parameters<PatientController['createPatient']>[1];

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PatientController],
      providers: [
        {
          provide: PatientService,
          useValue: mockPatientService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn() })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: jest.fn() })
      .compile();

    controller = module.get<PatientController>(PatientController);
    service = module.get<PatientService>(PatientService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should create a patient', async () => {
    const patientData = { name: 'John Doe' } as Parameters<
      PatientController['createPatient']
    >[0];
    const result = await controller.createPatient(patientData, request);
    expect(service.createPatient).toHaveBeenCalledWith(
      patientData,
      request.user,
    );
    expect(result.status).toBe(201);
    expect(result.message).toBe('Patient created successfully');
  });

  it('should get patients by name', async () => {
    const search = { name: 'John' };
    const result = await controller.getPatients(search, request);
    expect(service.getPatient).toHaveBeenCalledWith(search, request.user);
    expect(result.status).toBe(200);
    expect(result.data).toEqual([{ name: 'John Doe' }]);
  });

  it('should get a single patient by id', async () => {
    const id = '507f191e810c19729de860ea';
    const result = await controller.getSinglePatient(id, request);
    expect(service.getSinglePatient).toHaveBeenCalledWith(id, request.user);
    expect(result.status).toBe(200);
    expect(result.data).toEqual({ id: 1, name: 'John Doe' });
  });

  it('should delete a patient by id', async () => {
    const id = '507f191e810c19729de860ea';
    const result = await controller.deletePatient(id, request);
    expect(service.deletePatient).toHaveBeenCalledWith(id, request.user);
    expect(result.status).toBe(200);
  });
});
