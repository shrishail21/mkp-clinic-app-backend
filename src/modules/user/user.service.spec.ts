import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Role } from 'src/schema/user.schema';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;
  let userModel: { find: jest.Mock };

  beforeEach(async () => {
    userModel = { find: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        { provide: getModelToken('User'), useValue: userModel },
        { provide: getModelToken('Clinic'), useValue: {} },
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
      '_id name email phoneNumber specialization role clinicId',
    );
  });
});
