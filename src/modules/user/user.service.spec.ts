import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;
  let userModel: { find: jest.Mock };
  let clinicModel: { findById: jest.Mock };

  beforeEach(async () => {
    userModel = { find: jest.fn() };
    clinicModel = { findById: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        { provide: getModelToken('User'), useValue: userModel },
        { provide: getModelToken('Clinic'), useValue: clinicModel },
      ],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('fetches active clinic doctors without returning credentials', async () => {
    const clinicId = new Types.ObjectId().toString();
    const query = {
      select: jest.fn(),
      exec: jest.fn().mockResolvedValue([]),
    };
    query.select.mockReturnValue(query);
    userModel.find.mockReturnValue(query);

    await service.getDoctorByClinicId(clinicId);

    expect(userModel.find).toHaveBeenCalledWith({
      role: { $in: [Role.DOCTOR, Role.ADMIN] },
      clinicId: new Types.ObjectId(clinicId),
      delete_status: { $ne: true },
    });
    expect(query.select).toHaveBeenCalledWith(
      '_id name email phoneNumber specialization role clinicId consultationFee registrationNumber',
    );
  });

  it('includes organization admins as providers for clinics in their organization', async () => {
    const clinicId = new Types.ObjectId().toString();
    const organizationId = new Types.ObjectId();
    const clinicQuery = {
      exec: jest.fn().mockResolvedValue({ organizationId }),
    };
    clinicModel.findById.mockReturnValue(clinicQuery);
    const query = {
      select: jest.fn(),
      exec: jest.fn().mockResolvedValue([]),
    };
    query.select.mockReturnValue(query);
    userModel.find.mockReturnValue(query);

    await service.getClinicProviders(clinicId);

    expect(userModel.find).toHaveBeenCalledWith({
      delete_status: { $ne: true },
      $or: [
        {
          clinicId: new Types.ObjectId(clinicId),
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
  });
});
