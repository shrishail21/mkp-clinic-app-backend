import { ConflictException } from '@nestjs/common';
import { Types } from 'mongoose';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import { OrganizationService } from './organization.service';

describe('OrganizationService', () => {
  const organizationId = new Types.ObjectId();
  const clinicId = new Types.ObjectId();
  const user = {
    id: new Types.ObjectId().toString(),
    clinicId: clinicId.toString(),
    organizationId: organizationId.toString(),
    organizationRole: OrganizationRole.OWNER,
    role: Role.ADMIN,
  };
  let organizationModel: any;
  let clinicModel: any;
  let userModel: any;
  let organizationCodeSequenceModel: any;
  let service: OrganizationService;

  beforeEach(() => {
    organizationModel = {
      create: jest.fn().mockResolvedValue({}),
      findById: jest.fn(),
    };
    clinicModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      findOneAndUpdate: jest.fn(),
      countDocuments: jest.fn(),
    };
    userModel = { find: jest.fn(), updateMany: jest.fn() };
    organizationCodeSequenceModel = {
      findOneAndUpdate: jest.fn(),
    };
    service = new OrganizationService(
      organizationModel as never,
      clinicModel as never,
      userModel as never,
      {} as never,
      {} as never,
      organizationCodeSequenceModel as never,
    );
  });

  it('creates a stable organization code from initials and a unique sequence', async () => {
    const sequenceQuery = {
      exec: jest.fn().mockResolvedValue({ value: 42 }),
    };
    organizationCodeSequenceModel.findOneAndUpdate.mockReturnValue(
      sequenceQuery,
    );

    await service.createOrganization('North Star Health');

    expect(organizationCodeSequenceModel.findOneAndUpdate).toHaveBeenCalledWith(
      { name: 'organization-code' },
      { $inc: { value: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    expect(organizationModel.create).toHaveBeenCalledWith({
      name: 'North Star Health',
      code: 'NSH-0042',
    });
  });

  it('returns each clinic with its doctors and organization owners as care providers', async () => {
    const clinic = {
      _id: clinicId,
      toObject: () => ({ _id: clinicId, name: 'North Star Main' }),
    };
    const doctor = {
      _id: new Types.ObjectId(),
      clinicId,
      name: 'Jane Doctor',
      role: Role.DOCTOR,
    };
    const owner = {
      _id: new Types.ObjectId(),
      clinicId: new Types.ObjectId(),
      organizationId,
      organizationRole: OrganizationRole.OWNER,
      name: 'Organization Owner',
      role: Role.ADMIN,
    };
    const organizationQuery = {
      select: jest.fn(),
      exec: jest
        .fn()
        .mockResolvedValue({ _id: organizationId, name: 'North Star' }),
    };
    organizationQuery.select.mockReturnValue(organizationQuery);
    const clinicQuery = {
      select: jest.fn(),
      sort: jest.fn(),
      exec: jest.fn().mockResolvedValue([clinic]),
    };
    clinicQuery.select.mockReturnValue(clinicQuery);
    clinicQuery.sort.mockReturnValue(clinicQuery);
    const userQuery = {
      select: jest.fn(),
      sort: jest.fn(),
      lean: jest.fn(),
      exec: jest.fn().mockResolvedValue([doctor, owner]),
    };
    userQuery.select.mockReturnValue(userQuery);
    userQuery.sort.mockReturnValue(userQuery);
    userQuery.lean.mockReturnValue(userQuery);
    organizationModel.findById.mockReturnValue(organizationQuery);
    clinicModel.find.mockReturnValue(clinicQuery);
    userModel.find.mockReturnValue(userQuery);

    const result = await service.getCurrentContext(user);

    expect(userQuery.select).toHaveBeenCalledWith(
      '_id clinicId organizationId organizationRole name email phoneNumber specialization role',
    );
    expect(result.clinics[0].doctors).toEqual([doctor, owner]);
  });

  it('updates clinic fields within the organization scope', async () => {
    const clinic = {
      _id: clinicId,
      name: 'North Star Main',
      phoneNumber: '555-0001',
    };
    const updateQuery = {
      exec: jest.fn().mockResolvedValue({ ...clinic, address: 'New address' }),
    };
    clinicModel.findOne.mockResolvedValue(clinic);
    clinicModel.findOneAndUpdate.mockReturnValue(updateQuery);

    await service.updateClinic(user, clinicId.toString(), {
      address: 'New address',
    });

    expect(clinicModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: clinicId,
        organizationId,
        delete_status: { $ne: true },
      },
      { $set: { address: 'New address' } },
      { new: true, runValidators: true },
    );
  });

  it('allows a clinic admin to manage clinics without an organization role', async () => {
    const clinic = {
      _id: clinicId,
      name: 'North Star Main',
      phoneNumber: '555-0001',
    };
    const updateQuery = {
      exec: jest.fn().mockResolvedValue({ ...clinic, address: 'New address' }),
    };
    clinicModel.findOne.mockResolvedValue(clinic);
    clinicModel.findOneAndUpdate.mockReturnValue(updateQuery);

    await service.updateClinic(
      { ...user, organizationRole: undefined },
      clinicId.toString(),
      { address: 'New address' },
    );

    expect(clinicModel.findOneAndUpdate).toHaveBeenCalled();
  });

  it('archives a clinic without deleting its records', async () => {
    const clinic = { _id: clinicId };
    const fallbackClinic = { _id: new Types.ObjectId() };
    const deletedClinic = { _id: clinicId, delete_status: true };
    const deleteQuery = {
      exec: jest.fn().mockResolvedValue(deletedClinic),
    };
    clinicModel.findOne
      .mockResolvedValueOnce(clinic)
      .mockResolvedValueOnce(fallbackClinic);
    clinicModel.countDocuments.mockResolvedValue(2);
    clinicModel.findOneAndUpdate.mockReturnValue(deleteQuery);

    const result = await service.deleteClinic(user, clinicId.toString());

    expect(clinicModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: clinicId,
        organizationId,
        delete_status: { $ne: true },
      },
      {
        $set: {
          delete_status: true,
          deletedAt: expect.any(Date),
        },
      },
      { new: true },
    );
    expect(userModel.updateMany).toHaveBeenCalledWith(
      {
        organizationId,
        clinicId,
        organizationRole: {
          $in: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
        },
        delete_status: { $ne: true },
      },
      { $set: { clinicId: fallbackClinic._id } },
    );
    expect(result.clinic).toBe(deletedClinic);
  });

  it('prevents archiving the final active clinic', async () => {
    clinicModel.findOne.mockResolvedValue({ _id: clinicId });
    clinicModel.countDocuments.mockResolvedValue(1);

    await expect(
      service.deleteClinic(user, clinicId.toString()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(clinicModel.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
