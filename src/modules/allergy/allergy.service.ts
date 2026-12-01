import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AllergyDto } from 'src/dto/allergy.dto';
import { Allergy } from 'src/schema/allergy.schema';

@Injectable()
export class AllergyService {
  constructor(
    @InjectModel('Allergy') private readonly allergyModel: Model<Allergy>,
  ) {}

  create(allergy: AllergyDto) {
    return this.allergyModel.create(allergy);
  }

  findAll(search?: string) {
    const trimmedSearch = search?.trim();
    const filter = trimmedSearch
      ? { name: { $regex: this.escapeRegExp(trimmedSearch), $options: 'i' } }
      : {};
    return this.allergyModel.find(filter).sort({ name: 1 }).exec();
  }

  private escapeRegExp(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
