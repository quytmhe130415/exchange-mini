import { Test, TestingModule } from '@nestjs/testing';
import { SagaConsumer } from './saga.consumer';
import { DataSource } from 'typeorm';
import { OrderEntity } from '../database/entities/order.entity';
import { PortfolioEntity } from '../database/entities/portfolio.entity';
import { HoldingEntity } from '../database/entities/holding.entity';
import { OutboxEventEntity } from '../database/entities/outbox-event.entity';
import { of, throwError } from 'rxjs';
import { 
  ORDER_SIDE_BUY, 
  ORDER_SIDE_SELL, 
  ORDER_STATUS_PENDING, 
  ORDER_STATUS_FILLED, 
  ORDER_STATUS_REJECTED, 
  EVENT_TYPE_ORDER_CREATED, 
  EVENT_TYPE_ORDER_EXECUTED, 
  EVENT_TYPE_ORDER_REJECTED, 
  MARKET_PACKAGE 
} from '../common/constants/order.constants';

describe('SagaConsumer', () => {
  let consumer: SagaConsumer;
  let dataSource: jest.Mocked<DataSource>;

  const mockMarketGrpcService = {
    getPrice: jest.fn(),
  };

  const mockGrpcClient = {
    getService: jest.fn().mockReturnValue(mockMarketGrpcService),
  };

  // Mock QueryRunner
  const mockQueryRunner = {
    connect: jest.fn().mockResolvedValue(undefined),
    startTransaction: jest.fn().mockResolvedValue(undefined),
    commitTransaction: jest.fn().mockResolvedValue(undefined),
    rollbackTransaction: jest.fn().mockResolvedValue(undefined),
    release: jest.fn().mockResolvedValue(undefined),
    manager: {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation((entity) => Promise.resolve(entity)),
    },
  };

  const mockDataSource = {
    createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SagaConsumer],
      providers: [
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: MARKET_PACKAGE,
          useValue: mockGrpcClient,
        },
      ],
    }).compile();

    consumer = module.get<SagaConsumer>(SagaConsumer);
    dataSource = module.get(DataSource);

    // Kích hoạt onModuleInit để mock gRPC service
    consumer.onModuleInit();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(consumer).toBeDefined();
  });

  describe('handleOrderEvents', () => {
    it('should ignore event if eventType is not ORDER_CREATED', async () => {
      const message = {
        eventType: 'SOME_OTHER_EVENT',
        payload: {},
        eventId: 'event-1',
      };

      await consumer.handleOrderEvents(message);

      expect(mockMarketGrpcService.getPrice).not.toHaveBeenCalled();
      expect(dataSource.createQueryRunner).not.toHaveBeenCalled();
    });

    it('should handle stringified message and parse correctly', async () => {
      const message = JSON.stringify({
        eventType: EVENT_TYPE_ORDER_CREATED,
        payload: { orderId: 'order-1', userId: 'user-1', symbol: 'BTC', side: ORDER_SIDE_BUY, quantity: 2 },
        eventId: 'event-1',
      });

      mockMarketGrpcService.getPrice.mockReturnValue(of({ price: 1500 }));
      mockQueryRunner.manager.findOne.mockImplementation(async (entityClass, options) => {
        if (entityClass === OrderEntity) {
          const order = new OrderEntity();
          order.orderId = 'order-1';
          order.status = ORDER_STATUS_PENDING;
          return order;
        }
        if (entityClass === PortfolioEntity) {
          const portfolio = new PortfolioEntity();
          portfolio.userId = 'user-1';
          portfolio.cash = 5000;
          return portfolio;
        }
        return null;
      });

      await consumer.handleOrderEvents(message);

      expect(mockMarketGrpcService.getPrice).toHaveBeenCalledWith({ symbol: 'BTC' });
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('should reject order if getPrice fails', async () => {
      const message = {
        eventType: EVENT_TYPE_ORDER_CREATED,
        payload: { orderId: 'order-1', userId: 'user-1', symbol: 'BTC', side: ORDER_SIDE_BUY, quantity: 2 },
        eventId: 'event-1',
      };

      // Giả lập getPrice bị lỗi
      mockMarketGrpcService.getPrice.mockReturnValue(throwError(() => new Error('Market down')));

      // Giả lập rejectOrder database operations
      mockQueryRunner.manager.findOne.mockImplementation(async (entityClass) => {
        if (entityClass === OrderEntity) {
          const order = new OrderEntity();
          order.orderId = 'order-1';
          order.status = ORDER_STATUS_PENDING;
          return order;
        }
        return null;
      });

      await consumer.handleOrderEvents(message);

      // Sẽ kích hoạt rejectOrder helper, gọi createQueryRunner
      expect(dataSource.createQueryRunner).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      
      // Kiểm tra OrderEntity được lưu lại là REJECTED do Market Service unavailable
      const savedEntities = mockQueryRunner.manager.save.mock.calls.map(call => call[0]);
      const savedOrder = savedEntities.find(e => e instanceof OrderEntity) as OrderEntity;
      expect(savedOrder).toBeDefined();
      expect(savedOrder.status).toBe(ORDER_STATUS_REJECTED);
      expect(savedOrder.rejectReason).toBe('Market Service unavailable');
    });

    describe('BUY order side', () => {
      it('should execute BUY successfully if user has sufficient cash', async () => {
        const message = {
          eventType: EVENT_TYPE_ORDER_CREATED,
          payload: { orderId: 'order-1', userId: 'user-1', symbol: 'BTC', side: ORDER_SIDE_BUY, quantity: 2 },
          eventId: 'event-1',
        };

        mockMarketGrpcService.getPrice.mockReturnValue(of({ price: 1500 }));
        
        mockQueryRunner.manager.findOne.mockImplementation(async (entityClass, options) => {
          if (entityClass === OrderEntity) {
            const order = new OrderEntity();
            order.orderId = 'order-1';
            order.status = ORDER_STATUS_PENDING;
            return order;
          }
          if (entityClass === PortfolioEntity) {
            const portfolio = new PortfolioEntity();
            portfolio.userId = 'user-1';
            portfolio.cash = 4000; // Đủ tiền: 2 * 1500 = 3000
            return portfolio;
          }
          if (entityClass === HoldingEntity) {
            const holding = new HoldingEntity();
            holding.userId = 'user-1';
            holding.symbol = 'BTC';
            holding.quantity = 1;
            return holding;
          }
          return null;
        });

        await consumer.handleOrderEvents(message);

        // Đảm bảo commit transaction được gọi
        expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();

        // Đảm bảo portfolio cash bị trừ
        const savedEntities = mockQueryRunner.manager.save.mock.calls.map(call => call[0]);
        const savedPortfolio = savedEntities.find(e => e instanceof PortfolioEntity) as PortfolioEntity;
        expect(savedPortfolio.cash).toBe(1000); // 4000 - 3000

        // Đảm bảo holding quantity được cộng
        const savedHolding = savedEntities.find(e => e instanceof HoldingEntity) as HoldingEntity;
        expect(savedHolding.quantity).toBe(3); // 1 + 2

        // Đảm bảo Order chuyển thành FILLED
        const savedOrder = savedEntities.find(e => e instanceof OrderEntity) as OrderEntity;
        expect(savedOrder.status).toBe(ORDER_STATUS_FILLED);
        expect(savedOrder.price).toBe(1500);
        expect(savedOrder.totalValue).toBe(3000);

        // Đảm bảo lưu outbox event ORDER_EXECUTED
        const savedOutbox = savedEntities.find(e => e instanceof OutboxEventEntity) as OutboxEventEntity;
        expect(savedOutbox.eventType).toBe(EVENT_TYPE_ORDER_EXECUTED);
        expect(savedOutbox.payload.orderId).toBe('order-1');
      });

      it('should reject BUY if user has insufficient cash', async () => {
        const message = {
          eventType: EVENT_TYPE_ORDER_CREATED,
          payload: { orderId: 'order-1', userId: 'user-1', symbol: 'BTC', side: ORDER_SIDE_BUY, quantity: 2 },
          eventId: 'event-1',
        };

        mockMarketGrpcService.getPrice.mockReturnValue(of({ price: 1500 }));
        
        mockQueryRunner.manager.findOne.mockImplementation(async (entityClass, options) => {
          if (entityClass === OrderEntity) {
            const order = new OrderEntity();
            order.orderId = 'order-1';
            order.status = ORDER_STATUS_PENDING;
            return order;
          }
          if (entityClass === PortfolioEntity) {
            const portfolio = new PortfolioEntity();
            portfolio.userId = 'user-1';
            portfolio.cash = 2000; // Thiếu tiền: cần 3000
            return portfolio;
          }
          return null;
        });

        await consumer.handleOrderEvents(message);

        expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();

        const savedEntities = mockQueryRunner.manager.save.mock.calls.map(call => call[0]);
        
        // Không lưu Portfolio hay Holding
        const savedPortfolio = savedEntities.find(e => e instanceof PortfolioEntity);
        expect(savedPortfolio).toBeUndefined();

        // Order chuyển thành REJECTED
        const savedOrder = savedEntities.find(e => e instanceof OrderEntity) as OrderEntity;
        expect(savedOrder.status).toBe(ORDER_STATUS_REJECTED);
        expect(savedOrder.rejectReason).toBe('Insufficient balance');

        // Tạo outbox event ORDER_REJECTED
        const savedOutbox = savedEntities.find(e => e instanceof OutboxEventEntity) as OutboxEventEntity;
        expect(savedOutbox.eventType).toBe(EVENT_TYPE_ORDER_REJECTED);
        expect(savedOutbox.payload.rejectReason).toBe('Insufficient balance');
      });
    });

    describe('SELL order side', () => {
      it('should execute SELL successfully if user has sufficient holdings', async () => {
        const message = {
          eventType: EVENT_TYPE_ORDER_CREATED,
          payload: { orderId: 'order-2', userId: 'user-1', symbol: 'BTC', side: ORDER_SIDE_SELL, quantity: 2 },
          eventId: 'event-2',
        };

        mockMarketGrpcService.getPrice.mockReturnValue(of({ price: 1500 }));

        mockQueryRunner.manager.findOne.mockImplementation(async (entityClass, options) => {
          if (entityClass === OrderEntity) {
            const order = new OrderEntity();
            order.orderId = 'order-2';
            order.status = ORDER_STATUS_PENDING;
            return order;
          }
          if (entityClass === PortfolioEntity) {
            const portfolio = new PortfolioEntity();
            portfolio.userId = 'user-1';
            portfolio.cash = 1000;
            return portfolio;
          }
          if (entityClass === HoldingEntity) {
            const holding = new HoldingEntity();
            holding.userId = 'user-1';
            holding.symbol = 'BTC';
            holding.quantity = 5; // Đủ BTC: bán 2
            return holding;
          }
          return null;
        });

        await consumer.handleOrderEvents(message);

        expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();

        const savedEntities = mockQueryRunner.manager.save.mock.calls.map(call => call[0]);

        // Cập nhật holding trừ BTC
        const savedHolding = savedEntities.find(e => e instanceof HoldingEntity) as HoldingEntity;
        expect(savedHolding.quantity).toBe(3); // 5 - 2

        // Cập nhật portfolio cash cộng tiền
        const savedPortfolio = savedEntities.find(e => e instanceof PortfolioEntity) as PortfolioEntity;
        expect(savedPortfolio.cash).toBe(4000); // 1000 + 3000

        // Order chuyển thành FILLED
        const savedOrder = savedEntities.find(e => e instanceof OrderEntity) as OrderEntity;
        expect(savedOrder.status).toBe(ORDER_STATUS_FILLED);

        // Outbox event ORDER_EXECUTED
        const savedOutbox = savedEntities.find(e => e instanceof OutboxEventEntity) as OutboxEventEntity;
        expect(savedOutbox.eventType).toBe(EVENT_TYPE_ORDER_EXECUTED);
      });

      it('should reject SELL if user has insufficient holdings', async () => {
        const message = {
          eventType: EVENT_TYPE_ORDER_CREATED,
          payload: { orderId: 'order-2', userId: 'user-1', symbol: 'BTC', side: ORDER_SIDE_SELL, quantity: 2 },
          eventId: 'event-2',
        };

        mockMarketGrpcService.getPrice.mockReturnValue(of({ price: 1500 }));

        mockQueryRunner.manager.findOne.mockImplementation(async (entityClass, options) => {
          if (entityClass === OrderEntity) {
            const order = new OrderEntity();
            order.orderId = 'order-2';
            order.status = ORDER_STATUS_PENDING;
            return order;
          }
          if (entityClass === PortfolioEntity) {
            const portfolio = new PortfolioEntity();
            portfolio.userId = 'user-1';
            portfolio.cash = 1000;
            return portfolio;
          }
          if (entityClass === HoldingEntity) {
            const holding = new HoldingEntity();
            holding.userId = 'user-1';
            holding.symbol = 'BTC';
            holding.quantity = 1; // Thiếu BTC: bán 2 mà chỉ có 1
            return holding;
          }
          return null;
        });

        await consumer.handleOrderEvents(message);

        expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();

        const savedEntities = mockQueryRunner.manager.save.mock.calls.map(call => call[0]);

        // Không cập nhật cash hay holdings
        const savedHolding = savedEntities.find(e => e instanceof HoldingEntity);
        expect(savedHolding).toBeUndefined();
        const savedPortfolio = savedEntities.find(e => e instanceof PortfolioEntity);
        expect(savedPortfolio).toBeUndefined();

        // Order chuyển thành REJECTED
        const savedOrder = savedEntities.find(e => e instanceof OrderEntity) as OrderEntity;
        expect(savedOrder.status).toBe(ORDER_STATUS_REJECTED);
        expect(savedOrder.rejectReason).toBe('Insufficient assets');

        // Outbox event ORDER_REJECTED
        const savedOutbox = savedEntities.find(e => e instanceof OutboxEventEntity) as OutboxEventEntity;
        expect(savedOutbox.eventType).toBe(EVENT_TYPE_ORDER_REJECTED);
      });
    });

    it('should rollback and reject order if database transaction fails', async () => {
      const message = {
        eventType: EVENT_TYPE_ORDER_CREATED,
        payload: { orderId: 'order-1', userId: 'user-1', symbol: 'BTC', side: ORDER_SIDE_BUY, quantity: 2 },
        eventId: 'event-1',
      };

      mockMarketGrpcService.getPrice.mockReturnValue(of({ price: 1500 }));

      // Giả lập findOne ném ra lỗi để rollback transaction
      mockQueryRunner.manager.findOne.mockRejectedValue(new Error('Database deadlock'));

      await consumer.handleOrderEvents(message);

      // Phải rollback transaction
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      
      // Sau đó phải kích hoạt helper rejectOrder (createQueryRunner thứ 2 để thực hiện reject)
      expect(dataSource.createQueryRunner).toHaveBeenCalledTimes(2);
    });
  });
});
