import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { OrganizationRole, User, Role } from 'src/schema/user.schema';
import { CreateUserDto } from 'src/dto/create-user.dto';
import { CreateReceptionistDto } from 'src/dto/create-receptionist.dto';
import { CreateDoctorDto } from 'src/dto/create-doctor.dto';
import { UpdateUserDto } from 'src/dto/update-user.dto';
import { UpdatePasswordDto } from 'src/dto/update-password.dto';
import { Clinic } from 'src/schema/clinic.schema';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @InjectModel('User') private readonly userModel: Model<User>,
    @InjectModel('Clinic') private readonly clinicModel: Model<Clinic>,
  ) {}

  private async getClinicOrganizationId(
    clinicId?: string,
  ): Promise<Types.ObjectId> {
    if (!clinicId || !Types.ObjectId.isValid(clinicId)) {
      throw new BadRequestException('A valid clinic is required for this user');
    }
    const clinic = await this.clinicModel.findById(clinicId).exec();
    if (!clinic?.organizationId) {
      throw new NotFoundException('Clinic organization not found');
    }
    return clinic.organizationId;
  }

  async createUser(userData: CreateUserDto) {
    const checkEmailIsPresent = await this.findUserByEmail(userData.email);
    if (checkEmailIsPresent) {
      return {
        status: 409,
        message: 'Email already exists',
        error: ' Email already in use',
      };
    }
    const hashedPassword = await bcrypt.hash(userData.password, 10);

    // Create user object
    const organizationId = await this.getClinicOrganizationId(
      userData.clinicId,
    );
    const data = {
      ...userData,
      organizationId,
      organizationRole: undefined,
      password: hashedPassword,
    };

    // Save user
    const response = await new this.userModel(data).save();
    if (!response) {
      return {
        status: 400,
        message: 'User creation failed',
        error: 'Failed to create user',
      };
    }
    return { message: 'User created successfully', status: 201, error: null };
  }

  async getUserById(id: string, organizationId: string) {
    const user = await this.userModel.findOne({
      _id: id,
      organizationId: new Types.ObjectId(organizationId),
    });
    return {
      name: user?.name,
      email: user?.email,
      role: user?.role,
      joinedAt: user?.createdAt,
      phoneNumber: user?.phoneNumber,
    };
  }

  async findUserByEmail(email: string) {
    const user = await this.userModel.findOne({
      email: email,
    });
    return user;
  }

  async findOne(userId: number) {
    const user = await this.userModel.findOne({
      _id: userId,
    });
    return user;
  }

  async getProfile(id: string, organizationId: string) {
    const userId = new Types.ObjectId(id);
    const user = await this.userModel
      .findOne({
        _id: userId,
        organizationId: new Types.ObjectId(organizationId),
      })
      .populate('clinicId', 'name address phoneNumber email')
      .select('-password')
      .exec();
    return user;
  }

  async addDoctor(doctorData: CreateDoctorDto) {
    const existingUser = await this.userModel.findOne({
      email: doctorData.email,
    });
    if (existingUser) {
      return {
        status: 409,
        message: 'Email already exists',
        error: 'Email already in use',
      };
    }

    const hashedPassword = await bcrypt.hash(doctorData.password, 10);
    const organizationId = await this.getClinicOrganizationId(
      doctorData.clinicId,
    );
    const data = {
      ...doctorData,
      organizationId,
      organizationRole: undefined,
      password: hashedPassword,
      role: Role.DOCTOR,
    };

    const newDoctor = new this.userModel(data);
    const saved = await newDoctor.save();
    return {
      message: 'Doctor created successfully',
      status: 201,
      error: null,
      doctorId: saved._id,
    };
  }

  async addReceptionist(receptionistData: CreateReceptionistDto) {
    const checkEmailIsPresent = await this.userModel.findOne({
      email: receptionistData.email,
      clinicId: receptionistData.clinicId,
    });
    if (checkEmailIsPresent) {
      return {
        status: 409,
        message: 'Email already exists',
        error: ' Email already in use',
      };
    }
    const hashedPassword = await bcrypt.hash(receptionistData.password, 10);
    const organizationId = await this.getClinicOrganizationId(
      receptionistData.clinicId,
    );
    const data = {
      ...receptionistData,
      organizationId,
      organizationRole: undefined,
      password: hashedPassword,
    };
    const newReceptionist = new this.userModel(data);
    return newReceptionist.save();
  }

  async getReceptionistsByClinicId(clinicId: string) {
    if (!Types.ObjectId.isValid(clinicId)) return [];
    return this.userModel
      .find({
        role: Role.RECEPTIONIST,
        clinicId: new Types.ObjectId(clinicId),
      })
      .select('-password')
      .exec();
  }

  async getDoctorByClinicId(id: string) {
    const clinicId = new Types.ObjectId(id);
    return this.userModel
      .find({
        role: { $in: [Role.DOCTOR, Role.ADMIN] },
        clinicId,
        delete_status: { $ne: true },
      })
      .select(
        '_id name email phoneNumber specialization role clinicId consultationFee registrationNumber',
      )
      .exec();
  }

  async getClinicProviders(id: string) {
    const organizationId = await this.getClinicOrganizationId(id);
    const clinicId = new Types.ObjectId(id);
    return this.userModel
      .find({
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
      })
      .select(
        '_id name email phoneNumber specialization role clinicId organizationRole consultationFee registrationNumber',
      )
      .exec();
  }

  deleteUser(id: string, organizationId: string, clinicId: string) {
    return this.userModel
      .findOneAndDelete({
        _id: id,
        organizationId: new Types.ObjectId(organizationId),
        clinicId: new Types.ObjectId(clinicId),
      })
      .exec();
  }

  async updateUser(
    id: string,
    updateData: UpdateUserDto,
    organizationId: string,
    clinicId: string,
  ) {
    try {
      const updates: Partial<User> = {};
      if (updateData.name !== undefined) updates.name = updateData.name;
      if (updateData.email !== undefined) updates.email = updateData.email;
      if (updateData.role !== undefined) updates.role = updateData.role;
      if (updateData.doctorId !== undefined) {
        updates.doctorId = new Types.ObjectId(updateData.doctorId);
      }
      if (updateData.adminId !== undefined) {
        updates.adminId = new Types.ObjectId(updateData.adminId);
      }
      if (updateData.specialization !== undefined) {
        updates.specialization = updateData.specialization;
      }
      if (updateData.phoneNumber !== undefined) {
        updates.phoneNumber = updateData.phoneNumber;
      }
      if (updateData.consultationFee !== undefined) {
        updates.consultationFee = updateData.consultationFee;
      }
      if (updateData.registrationNumber !== undefined) {
        updates.registrationNumber = updateData.registrationNumber;
      }

      const updatedUser = await this.userModel
        .findOneAndUpdate(
          {
            _id: id,
            organizationId: new Types.ObjectId(organizationId),
            clinicId: new Types.ObjectId(clinicId),
          },
          { $set: updates },
          { new: true },
        )
        .exec();
      return updatedUser;
    } catch (error) {
      this.logger.error(
        'Error updating user',
        error instanceof Error ? error.stack : String(error),
      );
      throw new Error('User update failed');
    }
  }

  async updatePassword(
    id: string,
    passwordData: UpdatePasswordDto,
    organizationId: string,
  ) {
    try {
      const organizationObjectId = new Types.ObjectId(organizationId);
      const user = await this.userModel
        .findOne({ _id: id, organizationId: organizationObjectId })
        .exec();
      if (!user) {
        return {
          status: 404,
          message: 'User not found',
          error: 'No user with the provided ID',
        };
      }
      const isPasswordMatch = await bcrypt.compare(
        passwordData.currentPassword,
        user.password,
      );
      if (!isPasswordMatch) {
        return {
          status: 400,
          message: 'Current password is incorrect',
          error: 'Incorrect current password',
        };
      }
      const hashedNewPassword = await bcrypt.hash(passwordData.newPassword, 10);
      const updatedUser = await this.userModel
        .findByIdAndUpdate(
          { _id: id, organizationId: organizationObjectId },
          { $set: { password: hashedNewPassword } },
          { new: true },
        )
        .exec();
      return {
        status: 200,
        message: 'Password updated successfully',
        error: null,
        updatedUser,
      };
    } catch (error) {
      this.logger.error(
        'Error updating password',
        error instanceof Error ? error.stack : String(error),
      );
      throw new Error('Password update failed');
    }
  }

  getAllDoctors(id: string) {
    return this.getClinicProviders(id);
  }
}
