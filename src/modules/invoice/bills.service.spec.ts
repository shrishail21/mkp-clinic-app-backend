import { BillsService } from './bills.service';

describe('BillsService', () => {
  const invoiceModel = {
    collection: {
      indexes: jest.fn(),
      dropIndex: jest.fn(),
    },
  };
  let service: BillsService;

  beforeEach(() => {
    jest.clearAllMocks();
    invoiceModel.collection.indexes.mockResolvedValue([
      { name: '_id_', key: { _id: 1 } },
      { name: 'expiresAt_1', key: { expiresAt: 1 }, expireAfterSeconds: 0 },
      { name: 'createdAt_1', key: { createdAt: 1 } },
    ]);
    service = new BillsService(
      invoiceModel,
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
    );
  });

  it('removes only the legacy invoice TTL index', async () => {
    await service.onModuleInit();

    expect(invoiceModel.collection.dropIndex).toHaveBeenCalledTimes(1);
    expect(invoiceModel.collection.dropIndex).toHaveBeenCalledWith('expiresAt_1');
  });
});
