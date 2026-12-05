import { Injectable, Logger } from '@nestjs/common';
import { CreateLabTestBillingDto } from './dto/create-lab-test-billing.dto';
import { UpdateLabTestBillingDto } from './dto/update-lab-test-billing.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Injectable()
export class LabTestBillingService {
  private readonly logger = new Logger(LabTestBillingService.name);

  constructor(
    @InjectModel('LabTestBilling') private labTestBillingModel: any,
  ) {}

  create(
    createLabTestBillingDto: CreateLabTestBillingDto,
    clinicId: string,
    taxConfigured: boolean,
  ) {
    try {
      const data = new this.labTestBillingModel({
        ...createLabTestBillingDto,
        clinicId: new Types.ObjectId(clinicId),
        taxConfigured: taxConfigured && createLabTestBillingDto.gstRate != null,
      });
      return data.save();
    } catch (error) {
      this.logger.error(
        'Error creating LabTestBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  findAll(clinicId: string) {
    try {
      return this.labTestBillingModel
        .find({ clinicId: new Types.ObjectId(clinicId) })
        .exec();
    } catch (error) {
      this.logger.error(
        'Error finding LabTestBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  findOne(id: string) {
    try {
      const clinicId = new Types.ObjectId(id);
      return this.labTestBillingModel.find({ clinicId }).exec();
    } catch (error) {
      this.logger.error(
        'Error finding LabTestBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  update(
    id: string,
    updateLabTestBillingDto: UpdateLabTestBillingDto,
    clinicId: string,
    taxConfigured: boolean,
  ) {
    try {
      const Id = new Types.ObjectId(id);
      const safeUpdateDto: UpdateLabTestBillingDto = {
        ...updateLabTestBillingDto,
      };
      delete (
        safeUpdateDto as UpdateLabTestBillingDto & { taxConfigured?: boolean }
      ).taxConfigured;
      return this.labTestBillingModel
        .findOneAndUpdate(
          { _id: Id, clinicId: new Types.ObjectId(clinicId) },
          {
            ...safeUpdateDto,
            clinicId: new Types.ObjectId(clinicId),
            ...(taxConfigured && updateLabTestBillingDto.gstRate != null
              ? { taxConfigured: true }
              : {}),
          },
          { new: true },
        )
        .exec();
    } catch (error) {
      this.logger.error(
        'Error updating LabTestBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  remove(id: string, clinicId: string) {
    try {
      const Id = new Types.ObjectId(id);
      return this.labTestBillingModel
        .findOneAndDelete({
          _id: Id,
          clinicId: new Types.ObjectId(clinicId),
        })
        .exec();
    } catch (error) {
      this.logger.error(
        'Error removing LabTestBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }
}
