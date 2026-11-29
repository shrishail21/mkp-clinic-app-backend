import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AddOrganizationClinicDto } from 'src/dto/add-organization-clinic.dto';
import { UpdateOrganizationClinicDto } from 'src/dto/update-organization-clinic.dto';
import { Clinic } from 'src/schema/clinic.schema';
import { OrganizationDocument } from 'src/schema/organization.schema';
import { OrganizationCodeSequence } from 'src/schema/organization-code-sequence.schema';
import { Patient } from 'src/schema/patient.schema';
import { Prescription } from 'src/schema/prescriptions.schema';
import { OrganizationRole, Role, User } from 'src/schema/user.schema';

type OrganizationUser = {
  id: string;
  clinicId: string;
  organizationId?: string;
  organizationRole?: OrganizationRole;
  role: Role;
};

@Injectable()
export class OrganizationService implements OnModuleInit {
  private readonly logger = new Logger(OrganizationService.name);

  constructor(
    @InjectModel('Organization')
    private readonly organizationModel: Model<OrganizationDocument>,
    @InjectModel('Clinic') private readonly clinicModel: Model<Clinic>,
    @InjectModel('User') private readonly userModel: Model<User>,
    @InjectModel('Patient') private readonly patientModel: Model<Patient>,
    @InjectModel('Prescription')
    private readonly prescriptionModel: Model<Prescription>,
    @InjectModel('OrganizationCodeSequence')
    private readonly organizationCodeSequenceModel: Model<OrganizationCodeSequence>,
  ) {}

  async onModuleInit(): Promise<void> {
    const clinics = await this.clinicModel
      .find({ organizationId: null })
      .select('_id name')
      .exec();

    for (const clinic of clinics) {
      const organization = await this.createOrganization(clinic.name);
      await this.clinicModel.updateOne(
        { _id: clinic._id, organizationId: null },
        { $set: { organizationId: organization._id } },
      );
      await this.userModel.updateMany(
        { clinicId: clinic._id, organizationId: null },
        { $set: { organizationId: organization._id } },
      );
      await this.userModel.updateMany(
        {
          clinicId: clinic._id,
          role: Role.ADMIN,
          organizationRole: null,
        },
        { $set: { organizationRole: OrganizationRole.OWNER } },
      );
      await this.patientModel.updateMany(
        { clinicId: clinic._id, organizationId: null },
        { $set: { organizationId: organization._id } },
      );
      this.logger.log(
        `Created an organization for legacy clinic ${String(clinic._id)}`,
      );
    }

    const organizationsWithoutCode = await this.organizationModel
      .find({ $or: [{ code: null }, { code: { $exists: false } }] })
      .select('_id name')
      .exec();
    for (const organization of organizationsWithoutCode) {
      const code = await this.nextOrganizationCode(organization.name);
      await this.organizationModel.updateOne(
        {
          _id: organization._id,
          $or: [{ code: null }, { code: { $exists: false } }],
        },
        { $set: { code } },
      );
    }

    const prescriptions = await this.prescriptionModel
      .find({ $or: [{ clinicId: null }, { clinicId: { $exists: false } }] })
      .select('_id patient')
      .lean()
      .exec();
    for (const prescription of prescriptions) {
      const patient = await this.patientModel
        .findById(prescription.patient)
        .select('clinicId')
        .lean()
        .exec();
      if (patient?.clinicId) {
        await this.prescriptionModel.updateOne(
          {
            _id: prescription._id,
            $or: [{ clinicId: null }, { clinicId: { $exists: false } }],
          },
          { $set: { clinicId: patient.clinicId } },
        );
      }
    }
  }

  async createOrganization(name: string) {
    const code = await this.nextOrganizationCode(name);
    return this.organizationModel.create({ name, code });
  }

  private async nextOrganizationCode(name: string): Promise<string> {
    const sequence = await this.organizationCodeSequenceModel
      .findOneAndUpdate(
        { name: 'organization-code' },
        { $inc: { value: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      )
      .exec();
    if (!sequence) {
      throw new InternalServerErrorException(
        'Unable to allocate an organization code',
      );
    }

    const normalizedName = name
      .trim()
      .split(/\s+/)
      .map((word) => word.replace(/[^a-zA-Z0-9]/g, ''))
      .filter(Boolean);
    const initials = normalizedName.map((word) => word[0]).join('');
    const letters = normalizedName.join('').toUpperCase();
    let prefix = initials.toUpperCase().slice(0, 3);
    for (const character of letters) {
      if (prefix.length === 3) {
        break;
      }
      if (!prefix.includes(character)) {
        prefix += character;
      }
    }
    prefix = (prefix || 'ORG').padEnd(3, 'X').slice(0, 3);

    return `${prefix}-${String(sequence.value).padStart(4, '0')}`;
  }

  async getCurrentContext(user: OrganizationUser) {
    if (!user.organizationId || !Types.ObjectId.isValid(user.organizationId)) {
      throw new ForbiddenException(
        'Your account is not assigned to an organization',
      );
    }

    const organization = await this.organizationModel
      .findById(user.organizationId)
      .select('_id name')
      .exec();
    if (!organization) {
      throw new ForbiddenException('Your organization could not be found');
    }

    const clinicQuery: Record<string, unknown> = {
      organizationId: organization._id,
      delete_status: { $ne: true },
    };
    if (
      user.organizationRole !== OrganizationRole.OWNER &&
      user.organizationRole !== OrganizationRole.ADMIN
    ) {
      clinicQuery._id = new Types.ObjectId(user.clinicId);
    }

    const clinics = await this.clinicModel
      .find(clinicQuery)
      .select('_id name address phoneNumber email')
      .sort({ name: 1 })
      .exec();
    const doctors = clinics.length
      ? await this.userModel
          .find({
            delete_status: { $ne: true },
            $or: [
              {
                clinicId: { $in: clinics.map((clinic) => clinic._id) },
                role: { $in: [Role.DOCTOR, Role.ADMIN] },
              },
              {
                organizationId: organization._id,
                role: Role.ADMIN,
                organizationRole: {
                  $in: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
                },
              },
            ],
          })
          .select(
            '_id clinicId organizationId organizationRole name email phoneNumber specialization role',
          )
          .sort({ name: 1 })
          .lean()
          .exec()
      : [];
    const clinicsWithDoctors = clinics.map((clinic) => ({
      ...clinic.toObject(),
      doctors: doctors.filter(
        (doctor) =>
          String(doctor.clinicId) === String(clinic._id) ||
          (String(doctor.organizationId) === String(organization._id) &&
            (doctor.organizationRole === OrganizationRole.OWNER ||
              doctor.organizationRole === OrganizationRole.ADMIN)),
      ),
    }));

    return {
      organization: { id: organization._id, name: organization.name },
      organizationRole: user.organizationRole ?? null,
      currentClinicId: user.clinicId,
      clinics: clinicsWithDoctors,
    };
  }

  private assertOrganizationAdmin(user: OrganizationUser): void {
    if (
      !user.organizationId ||
      (user.organizationRole !== OrganizationRole.OWNER &&
        user.organizationRole !== OrganizationRole.ADMIN)
    ) {
      throw new ForbiddenException(
        'Only organization admins can manage clinics',
      );
    }
  }

  async addClinic(
    user: OrganizationUser,
    clinicData: AddOrganizationClinicDto,
  ) {
    this.assertOrganizationAdmin(user);

    const existing = await this.clinicModel.findOne({
      organizationId: new Types.ObjectId(user.organizationId),
      name: clinicData.name,
      phoneNumber: clinicData.phoneNumber,
      delete_status: { $ne: true },
    });
    if (existing) {
      throw new ConflictException(
        'A clinic with this name and phone already exists',
      );
    }

    return this.clinicModel.create({
      name: clinicData.name,
      address: clinicData.address,
      phoneNumber: clinicData.phoneNumber,
      email: clinicData.email,
      organizationId: new Types.ObjectId(user.organizationId),
    });
  }

  async updateClinic(
    user: OrganizationUser,
    clinicId: string,
    clinicData: UpdateOrganizationClinicDto,
  ) {
    this.assertOrganizationAdmin(user);
    if (!Types.ObjectId.isValid(clinicId)) {
      throw new BadRequestException('Invalid clinic ID');
    }

    const organizationId = new Types.ObjectId(user.organizationId);
    const clinicObjectId = new Types.ObjectId(clinicId);
    const clinic = await this.clinicModel.findOne({
      _id: clinicObjectId,
      organizationId,
      delete_status: { $ne: true },
    });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }

    const updates: UpdateOrganizationClinicDto = {};
    if (clinicData.name !== undefined) updates.name = clinicData.name.trim();
    if (clinicData.address !== undefined)
      updates.address = clinicData.address.trim();
    if (clinicData.phoneNumber !== undefined)
      updates.phoneNumber = clinicData.phoneNumber.trim();
    if (clinicData.email !== undefined)
      updates.email = clinicData.email.trim().toLowerCase();
    if (Object.keys(updates).length === 0) {
      throw new BadRequestException('At least one clinic field is required');
    }

    const nextName = updates.name ?? clinic.name;
    const nextPhoneNumber = updates.phoneNumber ?? clinic.phoneNumber;
    if (nextName !== clinic.name || nextPhoneNumber !== clinic.phoneNumber) {
      const duplicate = await this.clinicModel.findOne({
        _id: { $ne: clinicObjectId },
        organizationId,
        name: nextName,
        phoneNumber: nextPhoneNumber,
        delete_status: { $ne: true },
      });
      if (duplicate) {
        throw new ConflictException(
          'A clinic with this name and phone already exists',
        );
      }
    }

    const updatedClinic = await this.clinicModel
      .findOneAndUpdate(
        {
          _id: clinicObjectId,
          organizationId,
          delete_status: { $ne: true },
        },
        { $set: updates },
        { new: true, runValidators: true },
      )
      .exec();
    if (!updatedClinic) {
      throw new NotFoundException('Clinic not found');
    }
    return updatedClinic;
  }

  async deleteClinic(user: OrganizationUser, clinicId: string) {
    this.assertOrganizationAdmin(user);
    if (!Types.ObjectId.isValid(clinicId)) {
      throw new BadRequestException('Invalid clinic ID');
    }

    const organizationId = new Types.ObjectId(user.organizationId);
    const clinicObjectId = new Types.ObjectId(clinicId);
    const clinic = await this.clinicModel.findOne({
      _id: clinicObjectId,
      organizationId,
      delete_status: { $ne: true },
    });
    if (!clinic) {
      throw new NotFoundException('Clinic not found');
    }

    const activeClinicCount = await this.clinicModel.countDocuments({
      organizationId,
      delete_status: { $ne: true },
    });
    if (activeClinicCount <= 1) {
      throw new ConflictException(
        'An organization must have at least one active clinic',
      );
    }

    const fallbackClinic = await this.clinicModel.findOne({
      _id: { $ne: clinicObjectId },
      organizationId,
      delete_status: { $ne: true },
    });
    if (!fallbackClinic) {
      throw new ConflictException(
        'An organization must have at least one active clinic',
      );
    }

    await this.userModel.updateMany(
      {
        organizationId,
        clinicId: clinicObjectId,
        organizationRole: {
          $in: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
        },
        delete_status: { $ne: true },
      },
      { $set: { clinicId: fallbackClinic._id } },
    );

    const deletedClinic = await this.clinicModel
      .findOneAndUpdate(
        {
          _id: clinicObjectId,
          organizationId,
          delete_status: { $ne: true },
        },
        { $set: { delete_status: true, deletedAt: new Date() } },
        { new: true },
      )
      .exec();
    if (!deletedClinic) {
      throw new NotFoundException('Clinic not found');
    }
    return {
      message: 'Clinic archived successfully; its records were preserved',
      clinic: deletedClinic,
    };
  }
}
