import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type OrganizationCodeSequenceDocument = OrganizationCodeSequence &
  Document;

@Schema({ timestamps: false, autoIndex: true })
export class OrganizationCodeSequence {
  @Prop({ required: true, unique: true })
  name: string;

  @Prop({ required: true, default: 0 })
  value: number;
}

export const OrganizationCodeSequenceSchema = SchemaFactory.createForClass(
  OrganizationCodeSequence,
);
