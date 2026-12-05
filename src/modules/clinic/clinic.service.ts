import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { toTitleCase } from 'src/shared/functions/commonFunctions';
import { CreateClinicDto } from 'src/dto/create-clinic.dto';
import { Clinic } from 'src/schema/clinic.schema';
import { OrganizationRole, User } from 'src/schema/user.schema';
import { OrganizationService } from '../organization/organization.service';
import { UpdateBillingSettingsDto } from '../invoice/dto/bill.dto';

type SettingsActor = { clinicId: string; organizationId: string };

@Injectable()
export class ClinicService {
  private readonly logger = new Logger(ClinicService.name);

  constructor(
    @InjectModel('Clinic') private clinicModel: Model<Clinic>,
    @InjectModel('User') private userModel: Model<User>,
    private readonly organizationService: OrganizationService,
  ) {}

  private async findClinic(actor: SettingsActor) {
    const clinic = await this.clinicModel
      .findOne({
        _id: new Types.ObjectId(actor.clinicId),
        organizationId: new Types.ObjectId(actor.organizationId),
        delete_status: { $ne: true },
      })
      .select('billingSettings')
      .exec();
    if (!clinic) throw new NotFoundException('Clinic not found');
    return clinic;
  }

  async getBillingSettings(actor: SettingsActor, isAdmin: boolean) {
    const settings = (await this.findClinic(actor)).billingSettings;
    const upi = settings?.upi;
    const maxStaffDiscountPercent = settings?.maxStaffDiscountPercent ?? 10;
    if (!isAdmin) {
      return {
        upiEnabled: Boolean(upi?.enabled && upi.vpa),
        maxStaffDiscountPercent,
      };
    }
    return {
      upi: {
        enabled: upi?.enabled ?? false,
        vpa: upi?.vpa ?? '',
        displayName: upi?.displayName ?? '',
      },
      maxStaffDiscountPercent,
      gstin: settings?.gstin ?? '',
    };
  }

  async updateBillingSettings(
    actor: SettingsActor,
    dto: UpdateBillingSettingsDto,
  ) {
    const current = (await this.findClinic(actor)).billingSettings?.upi;
    const upi = {
      enabled: dto.upi?.enabled ?? current?.enabled ?? false,
      vpa: (dto.upi?.vpa ?? current?.vpa ?? '').trim(),
      displayName: (dto.upi?.displayName ?? current?.displayName ?? '').trim(),
    };
    if (upi.enabled && (!upi.vpa || !upi.displayName)) {
      throw new BadRequestException(
        'Enter the UPI ID and display name before enabling UPI payments',
      );
    }

    const updates: Record<string, unknown> = {};
    if (dto.upi) {
      updates['billingSettings.upi.enabled'] = upi.enabled;
      updates['billingSettings.upi.vpa'] = upi.vpa || null;
      updates['billingSettings.upi.displayName'] = upi.displayName || null;
    }
    if (dto.maxStaffDiscountPercent !== undefined) {
      updates['billingSettings.maxStaffDiscountPercent'] =
        dto.maxStaffDiscountPercent;
    }
    if (dto.gstin !== undefined) {
      updates['billingSettings.gstin'] = dto.gstin.trim() || null;
    }
    if (Object.keys(updates).length > 0) {
      await this.clinicModel
        .updateOne(
          {
            _id: new Types.ObjectId(actor.clinicId),
            organizationId: new Types.ObjectId(actor.organizationId),
          },
          { $set: updates },
        )
        .exec();
    }
    return this.getBillingSettings(actor, true);
  }

  async createClinic(clinicData: CreateClinicDto) {
    try {
      const existingClinic = await this.clinicModel.findOne({
        name: clinicData.name,
        phoneNumber: clinicData.phoneNumber,
        delete_status: false,
      });
      if (existingClinic) {
        throw new ConflictException('Clinic with this name already exists');
      }

      const organization = await this.organizationService.createOrganization(
        clinicData.organizationName?.trim() || clinicData.name,
      );
      const savedClinic = await this.clinicModel.create({
        name: clinicData.name,
        address: clinicData.address,
        phoneNumber: clinicData.phoneNumber,
        email: clinicData.email,
        organizationId: organization._id,
      });
      this.logger.log(
        `Clinic created successfully: ${String(savedClinic._id)}`,
      );

      const hashedPassword = await bcrypt.hash(clinicData.password, 10);
      const savedUser = await new this.userModel({
        name: toTitleCase(clinicData.adminName) || ' Admin',
        email: clinicData.email,
        password: hashedPassword,
        phoneNumber: clinicData.phoneNumber,
        role: 'Admin',
        clinicId: savedClinic._id,
        organizationId: organization._id,
        organizationRole: OrganizationRole.OWNER,
      }).save();
      this.logger.log(
        `Clinic admin user created successfully: ${String(savedUser._id)}`,
      );

      return {
        message: 'Clinic and admin user created successfully',
        clinic: savedClinic,
        user: savedUser,
      };
    } catch (error) {
      this.logger.error(
        'Error creating clinic',
        error instanceof Error ? error.stack : String(error),
      );
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to create clinic',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
