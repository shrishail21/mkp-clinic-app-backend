import { InvoiceService } from './invoice.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('InvoiceService', () => {
  let service: InvoiceService;
  let invoiceModel: any;
  const clinicId = '507f1f77bcf86cd799439012';

  beforeEach(() => {
    invoiceModel = {
      countDocuments: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      findOneAndUpdate: jest.fn(),
      collection: {
        indexes: jest.fn().mockResolvedValue([
          { name: '_id_', key: { _id: 1 } },
          { name: 'expiresAt_1', key: { expiresAt: 1 }, expireAfterSeconds: 0 },
          { name: 'createdAt_1', key: { createdAt: 1 } },
        ]),
        dropIndex: jest.fn().mockResolvedValue(undefined),
      },
    };

    service = new InvoiceService(invoiceModel, {} as any);
  });

  it('returns a 404-style pagination response when no invoices exist for the patient', async () => {
    const findQuery = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };

    invoiceModel.countDocuments.mockResolvedValue(0);
    invoiceModel.find.mockReturnValue(findQuery);

    const result = await service.findByPatientWithPagination(
      '507f191e810c19729de860ea',
      clinicId,
    );

    expect(result.status).toBe(404);
    expect(result.message).toBe('No invoices found for this patient');
    expect(result.data).toEqual([]);
    expect(result.pagination.total).toBe(0);
    expect(result.pagination.totalPages).toBe(1);
  });

  it('throws a 404 when no latest invoice exists for the patient', async () => {
    const findOneQuery = {
      sort: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    };
    invoiceModel.findOne.mockReturnValue(findOneQuery);

    await expect(
      service.getLatestInvoiceByPatient('507f191e810c19729de860ea', clinicId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(invoiceModel.findOne).toHaveBeenCalledWith({
      patientId: expect.any(Object),
      clinicId: expect.any(Object),
      delete_status: { $ne: true },
    });
    expect(findOneQuery.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  it('refuses to delete an invoice so it can be cancelled with an audit reason', async () => {
    expect(() =>
      service.remove('507f191e810c19729de860ea', clinicId),
    ).toThrow(BadRequestException);
    expect(invoiceModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('removes only the legacy invoice TTL index', async () => {
    await service.onModuleInit();

    expect(invoiceModel.collection.dropIndex).toHaveBeenCalledTimes(1);
    expect(invoiceModel.collection.dropIndex).toHaveBeenCalledWith('expiresAt_1');
  });
});
