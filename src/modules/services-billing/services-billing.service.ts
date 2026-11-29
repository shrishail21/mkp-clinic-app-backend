import { Injectable, Logger } from '@nestjs/common';
import { CreateServicesBillingDto } from './dto/create-services-billing.dto';
import { UpdateServicesBillingDto } from './dto/update-services-billing.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Injectable()
export class ServicesBillingService {
  private readonly logger = new Logger(ServicesBillingService.name);

  constructor(
    @InjectModel('ServicesBilling') private servicesBillingModel: any,
  ) {}
  create(createServicesBillingDto: CreateServicesBillingDto, clinicId: string) {
    try {
      const data = new this.servicesBillingModel({
        ...createServicesBillingDto,
        clinicId: new Types.ObjectId(clinicId),
      });
      return data.save();
    } catch (error) {
      this.logger.error(
        'Error creating ServicesBilling',
        error instanceof Error ? error.stack : String(error),
      );
      throw error; // rethrow or handle as needed
    }
  }

  findAll(clinicId: string) {
    return this.servicesBillingModel
      .find({ clinicId: new Types.ObjectId(clinicId) })
      .exec();
  }

  findOne(clinicId: string) {
    return this.servicesBillingModel
      .find({ clinicId: new Types.ObjectId(clinicId) })
      .exec();
  }

  update(
    id: string,
    updateServicesBillingDto: UpdateServicesBillingDto,
    clinicId: string,
  ) {
    const serviceId = new Types.ObjectId(id);
    return this.servicesBillingModel
      .findOneAndUpdate(
        { _id: serviceId, clinicId: new Types.ObjectId(clinicId) },
        { ...updateServicesBillingDto, clinicId: new Types.ObjectId(clinicId) },
        { new: true },
      )
      .exec();
  }

  remove(id: string, clinicId: string) {
    const serviceId = new Types.ObjectId(id);
    return this.servicesBillingModel
      .findOneAndDelete({
        _id: serviceId,
        clinicId: new Types.ObjectId(clinicId),
      })
      .exec();
  }
}
