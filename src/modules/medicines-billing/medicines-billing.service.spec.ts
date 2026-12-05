import { Types } from 'mongoose';
import { UpdateMedicinesBillingDto } from './dto/update-medicines-billing.dto';
import { MedicinesBillingService } from './medicines-billing.service';

describe('MedicinesBillingService', () => {
  const clinicId = new Types.ObjectId().toString();
  const medicineId = new Types.ObjectId().toString();
  let model: any;
  let service: MedicinesBillingService;

  beforeEach(() => {
    model = {
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({}),
      }),
    };
    service = new MedicinesBillingService(model);
  });

  it('does not trust a client-supplied taxConfigured marker', async () => {
    await service.update(
      medicineId,
      { taxConfigured: true } as UpdateMedicinesBillingDto & {
        taxConfigured: boolean;
      },
      clinicId,
      false,
    );

    const update = model.findOneAndUpdate.mock.calls[0][1];
    expect(update.taxConfigured).toBeUndefined();
  });

  it('marks an admin-reviewed rate as configured', async () => {
    await service.update(
      medicineId,
      { gstRate: 0 },
      clinicId,
      true,
    );

    const update = model.findOneAndUpdate.mock.calls[0][1];
    expect(update).toMatchObject({ gstRate: 0, taxConfigured: true });
  });
});
