import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ _id: false })
export class AllergyDetails {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  category: string;

  @Prop({ required: true, trim: true })
  description: string;
}

export const AllergyDetailsSchema =
  SchemaFactory.createForClass(AllergyDetails);

@Schema({ timestamps: true })
export class Allergy extends AllergyDetails {}

export const AllergySchema = SchemaFactory.createForClass(Allergy);
