import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PatientDto } from 'src/dto/patient.dto';
import { UpdatePatientDto } from 'src/dto/update-patient.dto';
import { Clinic } from 'src/schema/clinic.schema';
import { Organization } from 'src/schema/organization.schema';
import { Patient, PatientDocument } from 'src/schema/patient.schema';
import { OrganizationRole, Role } from 'src/schema/user.schema';
import { toTitleCase } from 'src/shared/functions/commonFunctions';

type PatientAccessUser = {
  clinicId: string;
  organizationId: string;
  organizationRole?: OrganizationRole;
  role: Role;
};

@Injectable()
export class PatientService {
  private readonly logger = new Logger(PatientService.name);

  constructor(
    @InjectModel('Patient') private readonly patientModel: Model<Patient>,
    @InjectModel('Clinic') private readonly clinicModel: Model<Clinic>,
    @InjectModel('Organization')
    private readonly organizationModel: Model<Organization>,
  ) {}

  async createPatient(
    patientData: PatientDto,
    user: PatientAccessUser,
  ): Promise<any> {
    if (!Types.ObjectId.isValid(user.organizationId)) {
      throw new ForbiddenException(
        'Your account is not assigned to an organization',
      );
    }

    const organizationId = new Types.ObjectId(user.organizationId);
    const clinicId = new Types.ObjectId(user.clinicId);
    const clinic = await this.clinicModel.findOne({
      _id: clinicId,
      organizationId,
      delete_status: { $ne: true },
    });
    if (!clinic) {
      throw new ForbiddenException('You do not have access to this clinic');
    }

    const existingPatient = await this.patientModel.findOne({
      organizationId,
      phoneNumber: patientData.phoneNumber,
      delete_status: { $ne: true },
    });
    if (existingPatient) {
      throw new ConflictException({
        message:
          'A patient with this phone number already exists in this organization',
        patientId: existingPatient._id,
      });
    }

    const organization = await this.organizationModel.findById(organizationId);
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    if (!organization.code) {
      throw new NotFoundException('Organization code not found');
    }
    const organizationCode = organization.code;
    const currentYear = new Date().getFullYear();
    const lastPatient = await this.patientModel
      .findOne({
        uhid: { $regex: `^${organizationCode}-${currentYear}-` },
      })
      .sort({ uhid: -1 })
      .exec();
    const lastUhidParts = lastPatient?.uhid?.split('-') ?? [];
    const lastSequence = Number.parseInt(
      lastUhidParts[lastUhidParts.length - 1] ?? '0',
      10,
    );
    const uhid = `${organizationCode}-${currentYear}-${String(
      lastSequence + 1,
    ).padStart(6, '0')}`;

    try {
      const patient = (await this.patientModel.create({
        name: toTitleCase(patientData.name),
        gender: patientData.gender,
        birthday: patientData.birthday,
        phoneNumber: patientData.phoneNumber,
        weight: patientData.weight,
        address: patientData.address,
        bloodPressure: patientData.bloodPressure,
        pulseRate: patientData.pulseRate,
        bloodSugarLevel: patientData.bloodSugarLevel,
        bloodGroup: patientData.bloodGroup,
        allergies: patientData.allergies,
        clinicId,
        organizationId,
        uhid,
      })) as PatientDocument;

      return {
        status: HttpStatus.CREATED,
        message: 'Patient created successfully',
        data: patient,
        error: null,
      };
    } catch (error) {
      this.logger.error(
        'Error creating patient',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  async getPatient(
    search: { name?: string; clinicId?: string },
    user: PatientAccessUser,
  ): Promise<any> {
    if (!Types.ObjectId.isValid(user.organizationId)) {
      throw new ForbiddenException(
        'Your account is not assigned to an organization',
      );
    }

    const query: Record<string, unknown> = {
      organizationId: new Types.ObjectId(user.organizationId),
      delete_status: { $ne: true },
    };
    if (search.name?.trim()) {
      const escapedName = search.name
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.name = { $regex: escapedName, $options: 'i' };
    }

    const data = await this.patientModel.find(query).limit(5).exec();
    return {
      status: data.length ? HttpStatus.OK : HttpStatus.NOT_FOUND,
      message: data.length
        ? 'Patients retrieved successfully'
        : 'No patients found',
      data,
      error: null,
    };
  }

  async getSinglePatient(id: string, user: PatientAccessUser): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid patient ID');
    }
    const patient = await this.patientModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(user.organizationId),
      delete_status: { $ne: true },
    });
    if (!patient) {
      throw new NotFoundException('Patient not found');
    }
    return {
      status: HttpStatus.OK,
      message: 'Patient retrieved successfully',
      data: patient,
      error: null,
    };
  }

  async updatePatient(
    id: string,
    updatePatientData: UpdatePatientDto,
    user: PatientAccessUser,
  ): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid patient ID');
    }

    const scope = {
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(user.organizationId),
      delete_status: { $ne: true },
    };
    const patient = await this.patientModel.findOne(scope);
    if (!patient) {
      throw new NotFoundException('Patient not found');
    }

    if (
      updatePatientData.phoneNumber &&
      updatePatientData.phoneNumber !== patient.phoneNumber
    ) {
      const duplicate = await this.patientModel.findOne({
        organizationId: patient.organizationId,
        phoneNumber: updatePatientData.phoneNumber,
        _id: { $ne: patient._id },
        delete_status: { $ne: true },
      });
      if (duplicate) {
        throw new ConflictException(
          'A patient with this phone number already exists in this organization',
        );
      }
    }

    const updates: Partial<
      Pick<
        Patient,
        | 'name'
        | 'gender'
        | 'birthday'
        | 'phoneNumber'
        | 'weight'
        | 'address'
        | 'bloodPressure'
        | 'pulseRate'
        | 'bloodSugarLevel'
        | 'bloodGroup'
        | 'allergies'
      >
    > = {};
    if (updatePatientData.name !== undefined) {
      updates.name = updatePatientData.name;
    }
    if (updatePatientData.gender !== undefined) {
      updates.gender = updatePatientData.gender;
    }
    if (updatePatientData.birthday !== undefined) {
      updates.birthday = updatePatientData.birthday;
    }
    if (updatePatientData.phoneNumber !== undefined) {
      updates.phoneNumber = updatePatientData.phoneNumber;
    }
    if (updatePatientData.weight !== undefined) {
      updates.weight = updatePatientData.weight;
    }
    if (updatePatientData.address !== undefined) {
      updates.address = updatePatientData.address;
    }
    if (updatePatientData.bloodPressure !== undefined) {
      updates.bloodPressure = updatePatientData.bloodPressure;
    }
    if (updatePatientData.pulseRate !== undefined) {
      updates.pulseRate = updatePatientData.pulseRate;
    }
    if (updatePatientData.bloodSugarLevel !== undefined) {
      updates.bloodSugarLevel = updatePatientData.bloodSugarLevel;
    }
    if (updatePatientData.bloodGroup !== undefined) {
      updates.bloodGroup = updatePatientData.bloodGroup;
    }
    if (updatePatientData.allergies !== undefined) {
      updates.allergies = updatePatientData.allergies;
    }

    const updatedPatient = await this.patientModel.findOneAndUpdate(
      scope,
      { $set: updates },
      { new: true, runValidators: true },
    );
    if (!updatedPatient) {
      throw new NotFoundException('Patient not found');
    }
    return {
      status: HttpStatus.OK,
      message: 'Patient updated successfully',
      data: updatedPatient,
      error: null,
    };
  }

  async deletePatient(id: string, user: PatientAccessUser): Promise<any> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid patient ID');
    }
    if (
      user.organizationRole !== OrganizationRole.OWNER &&
      user.organizationRole !== OrganizationRole.ADMIN
    ) {
      throw new ForbiddenException(
        'Only organization admins can archive patients',
      );
    }

    const archivedPatient = await this.patientModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        organizationId: new Types.ObjectId(user.organizationId),
        delete_status: { $ne: true },
      },
      {
        $set: { delete_status: true, deletedAt: new Date() },
        $unset: { expiresAt: 1 },
      },
      { new: true },
    );
    if (!archivedPatient) {
      throw new NotFoundException('Patient not found');
    }

    this.logger.log(
      `Patient archived without deleting clinical history: ${id}`,
    );
    return {
      status: HttpStatus.OK,
      message: 'Patient archived; clinical history was retained',
      data: archivedPatient,
      error: null,
    };
  }
}
