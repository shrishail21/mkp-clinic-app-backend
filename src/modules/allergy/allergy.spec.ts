import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { model } from 'mongoose';
import { AllergyDto } from 'src/dto/allergy.dto';
import { PatientDto } from 'src/dto/patient.dto';
import { UpdatePatientDto } from 'src/dto/update-patient.dto';
import { AllergySchema } from 'src/schema/allergy.schema';
import { PatientSchema } from 'src/schema/patient.schema';
import { AllergyController } from './allergy.controller';
import { AllergyService } from './allergy.service';

describe('Allergy catalog and patient details', () => {
  const allergy = {
    name: 'Penicillin',
    category: 'MEDICATION',
    description: 'Penicillin antibiotic allergy',
  };

  it('stores the catalog fields and embeds patient allergies without subdocument ids', async () => {
    const AllergyModel = model('AllergyTest', AllergySchema);
    const PatientModel = model('PatientAllergyTest', PatientSchema);
    const catalogEntry = new AllergyModel(allergy);
    const patient = new PatientModel({
      allergies: [allergy],
      bloodGroup: 'O+',
    });

    await expect(catalogEntry.validate()).resolves.toBeUndefined();
    expect(catalogEntry._id).toBeDefined();
    expect(catalogEntry.toObject()).toEqual(expect.objectContaining(allergy));
    expect(patient.toObject().allergies).toEqual([allergy]);
    expect(patient.bloodGroup).toBe('O+');
    expect(new PatientModel().allergies).toEqual([]);
    expect(AllergySchema.options.timestamps).toBe(true);
  });

  it.each([PatientDto, UpdatePatientDto])(
    'validates nested allergies in %s',
    async (dto) => {
      const pipe = new ValidationPipe();
      const metadata = { type: 'body' as const, metatype: dto };
      const patient = {
        name: 'Jane Doe',
        gender: 'Female',
        birthday: '2000-01-01',
        phoneNumber: '1234567890',
        weight: 60,
        clinicId: 'clinic-id',
      };
      await expect(
        pipe.transform({ ...patient, allergies: [allergy] }, metadata),
      ).resolves.toBeDefined();
      await expect(
        pipe.transform(
          { ...patient, allergies: [{ ...allergy, name: ' ' }] },
          metadata,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        pipe.transform({ ...patient, allergies: ['Penicillin'] }, metadata),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        pipe.transform({ ...patient, allergies: [[allergy]] }, metadata),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        pipe.transform({ ...patient, allergies: null }, metadata),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('rejects invalid catalog entries', async () => {
    const errors = await validate(
      plainToInstance(AllergyDto, { ...allergy, description: '' }),
    );
    expect(errors.map((error) => error.property)).toContain('description');
  });

  it('creates and lists catalog entries through the controller', async () => {
    const sort = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue([allergy]),
    });
    const allergyModel = {
      create: jest.fn().mockResolvedValue(allergy),
      find: jest.fn().mockReturnValue({ sort }),
    };
    const module = await Test.createTestingModule({
      providers: [
        AllergyService,
        { provide: getModelToken('Allergy'), useValue: allergyModel },
      ],
    }).compile();
    const service = module.get(AllergyService);
    const controller = new AllergyController(service);

    await expect(controller.create(allergy)).resolves.toEqual({
      message: 'Allergy created successfully',
      status: 201,
      data: allergy,
    });
    await expect(controller.findAll()).resolves.toEqual({
      message: 'Allergies retrieved successfully',
      status: 200,
      data: [allergy],
    });
    expect(allergyModel.create).toHaveBeenCalledWith(allergy);
    expect(sort).toHaveBeenCalledWith({ name: 1 });
  });
});
