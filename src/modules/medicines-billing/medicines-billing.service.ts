import { Injectable, Logger } from '@nestjs/common';
import { CreateMedicinesBillingDto } from './dto/create-medicines-billing.dto';
import { UpdateMedicinesBillingDto } from './dto/update-medicines-billing.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Injectable()
export class MedicinesBillingService {
  private readonly logger = new Logger(MedicinesBillingService.name);

  constructor(
    @InjectModel('MedicinesBilling') private medicinesBillingModel: any,
  ) {}

  create(
    createMedicinesBillingDto: CreateMedicinesBillingDto,
    clinicId: string,
    taxConfigured: boolean,
  ) {
    try {
      const data = new this.medicinesBillingModel({
        ...createMedicinesBillingDto,
        clinicId: new Types.ObjectId(clinicId),
        taxConfigured: taxConfigured && createMedicinesBillingDto.gstRate != null,
      });
      return data.save();
    } catch (error) {
      this.logger.error(
        'Error creating MedicinesBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  findAll(clinicId: string) {
    try {
      return this.medicinesBillingModel
        .find({ clinicId: new Types.ObjectId(clinicId) })
        .exec();
    } catch (error) {
      this.logger.error(
        'Error finding MedicinesBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  findOne(id: string) {
    try {
      const clinicId = new Types.ObjectId(id);
      return this.medicinesBillingModel.find({ clinicId }).exec();
    } catch (error) {
      this.logger.error(
        'Error finding MedicinesBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  update(
    id: string,
    updateMedicinesBillingDto: UpdateMedicinesBillingDto,
    clinicId: string,
    taxConfigured: boolean,
  ) {
    try {
      const medicineId = new Types.ObjectId(id);
      const safeUpdateDto: UpdateMedicinesBillingDto = {
        ...updateMedicinesBillingDto,
      };
      delete (
        safeUpdateDto as UpdateMedicinesBillingDto & { taxConfigured?: boolean }
      ).taxConfigured;
      return this.medicinesBillingModel
        .findOneAndUpdate(
          { _id: medicineId, clinicId: new Types.ObjectId(clinicId) },
          {
            ...safeUpdateDto,
            clinicId: new Types.ObjectId(clinicId),
            ...(taxConfigured && updateMedicinesBillingDto.gstRate != null
              ? { taxConfigured: true }
              : {}),
          },
          { new: true },
        )
        .exec();
    } catch (error) {
      this.logger.error(
        'Error updating MedicinesBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  remove(id: string, clinicId: string) {
    try {
      const medicineId = new Types.ObjectId(id);
      return this.medicinesBillingModel
        .findOneAndDelete({
          _id: medicineId,
          clinicId: new Types.ObjectId(clinicId),
        })
        .exec();
    } catch (error) {
      this.logger.error(
        'Error removing MedicinesBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }
}
