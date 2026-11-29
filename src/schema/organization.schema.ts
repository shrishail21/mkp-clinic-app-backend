import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type OrganizationDocument = Organization & Document;

@Schema({ timestamps: true, autoIndex: true })
export class Organization {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true, sparse: true, trim: true })
  code?: string;

  @Prop({ default: false })
  delete_status?: boolean;
}

export const OrganizationSchema = SchemaFactory.createForClass(Organization);
